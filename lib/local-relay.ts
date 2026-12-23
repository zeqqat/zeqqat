// MCP servers that run on someone's own computer (Blender's add-on, a local
// database), reached through the Zeqqat CLI (github.com/zeqqat/cli).
//
// The CLI signs in once (/oauth/device), starts the servers configured on
// that computer over stdio and keeps an outbound long-poll open to
// /api/cli/poll, so nothing on the computer listens for Zeqqat. A call takes
// the same road as any other MCP tool up to the moment it would go out
// (policy, kinds, secret handles, the running call_log row), then:
//
//   executor -> relay_call row (pending) -> CLI poll claims it -> the local
//   server runs it -> CLI posts /api/cli/result -> row done -> executor
//
// Rows are in Postgres so any replica can serve either side; a process-wide
// event emitter only shortens the wait when both sides are in one process.
// The CLI decides which commands run on the computer: Zeqqat only ever
// names a configured server and one of its tools.

import { createHash, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { cliDevice, relayCall } from "../db/schema";
import { decryptCredential, encryptCredential } from "./crypto";
import { newId } from "./id";
import { toolCallOutput } from "./mcp-proxy";

export const LOCAL_SCHEME = "zeqqat-local:";
// The CLI holds each poll this long, then asks again.
export const POLL_HOLD_MS = 25_000;
// A computer whose CLI hasn't polled for this long counts as offline.
export const ONLINE_WINDOW_MS = 60_000;
// How long a call waits for the computer to answer (a Blender render or a
// big import can take a while).
export const CALL_TIMEOUT_MS = 120_000;
// A pending call that no poll picked up in this long fails as offline.
const UNCLAIMED_MS = 35_000;
const MAX_CLAIM = 10;
// What a computer may send back for one call.
export const MAX_RESULT_BYTES = 5_000_000;

export const TOKEN_PREFIX = "zqd_";

type Emitter = EventEmitter;
// One emitter per process, shared by every route bundle (Next can load
// this module once per bundle).
const g = globalThis as { __zeqqatRelay?: Emitter };
const bus: Emitter = (g.__zeqqatRelay ??= new EventEmitter().setMaxListeners(0));

function waitFor(event: string, ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      bus.off(event, done);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    bus.on(event, done);
    signal?.addEventListener("abort", done);
  });
}

// ---------- tokens ----------

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function newDeviceToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function tokenHint(token: string): string {
  return `${TOKEN_PREFIX}…${token.slice(-4)}`;
}

export type Device = typeof cliDevice.$inferSelect;

// The device a bearer token belongs to, or null (unknown or revoked).
export async function deviceFromRequest(req: Request): Promise<Device | null> {
  const auth = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(auth);
  if (!m || !m[1].startsWith(TOKEN_PREFIX)) return null;
  const row = await db.query.cliDevice.findFirst({
    where: and(eq(cliDevice.tokenHash, sha256(m[1])), isNull(cliDevice.revokedAt)),
  });
  return row ?? null;
}

export function isOnline(d: Pick<Device, "lastSeenAt" | "revokedAt">, now = Date.now()): boolean {
  return !d.revokedAt && !!d.lastSeenAt && now - d.lastSeenAt.getTime() < ONLINE_WINDOW_MS;
}

export function localBaseUrl(deviceName: string, server: string): string {
  const host = deviceName.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "computer";
  return `${LOCAL_SCHEME}//${host}/${encodeURIComponent(server)}`;
}

export function isLocalBaseUrl(baseUrl: string): boolean {
  return baseUrl.startsWith(LOCAL_SCHEME);
}

async function touch(deviceId: string) {
  await db.update(cliDevice).set({ lastSeenAt: new Date() }).where(eq(cliDevice.id, deviceId));
}

// ---------- the executor's side ----------

export class RelayError extends Error {
  // The computer had picked the call up, so it may have run anyway.
  constructor(
    message: string,
    readonly maybeRan = false,
  ) {
    super(message);
  }
}

// Sends one tools/call to a server on the computer and waits for its answer.
// Throws RelayError when the computer is offline or doesn't answer in time.
export async function relayToolCall(p: {
  deviceId: string;
  server: string;
  tool: string;
  args: Record<string, unknown>;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<{ ok: boolean; text: string }> {
  const device = await db.query.cliDevice.findFirst({ where: eq(cliDevice.id, p.deviceId) });
  if (!device || device.revokedAt) {
    throw new RelayError("The computer this server ran on was signed out of Zeqqat. Run `zeqqat login` on it again.");
  }
  if (!isOnline(device)) {
    throw new RelayError(
      `${device.name} isn't connected to Zeqqat right now${device.lastSeenAt ? ` (last seen ${device.lastSeenAt.toISOString()})` : ""}. ` +
        "Tell the user to run `zeqqat start` on that computer.",
    );
  }

  const id = newId();
  await db.insert(relayCall).values({
    id,
    deviceId: device.id,
    server: p.server,
    tool: p.tool,
    arguments: encryptCredential(JSON.stringify(p.args)),
  });
  bus.emit(`device:${device.id}`);

  const deadline = Date.now() + (p.timeoutMs ?? CALL_TIMEOUT_MS);
  try {
    for (;;) {
      if (p.signal?.aborted) throw new RelayError("The call was cancelled.", true);
      const row = await db.query.relayCall.findFirst({ where: eq(relayCall.id, id) });
      if (!row) throw new RelayError("The call was lost on its way to the computer. Try again.", true);
      if (row.status === "done" && row.result) return row.result;
      if (row.status === "pending" && Date.now() - row.createdAt.getTime() > UNCLAIMED_MS) {
        throw new RelayError(`${device.name} didn't pick the call up. Its Zeqqat CLI may have stopped; tell the user to run \`zeqqat start\`.`);
      }
      if (Date.now() >= deadline) {
        throw new RelayError(
          row.status === "claimed"
            ? `${p.server} on ${device.name} took longer than ${Math.round((p.timeoutMs ?? CALL_TIMEOUT_MS) / 1000)} seconds to answer. It may still be running there.`
            : `${device.name} didn't answer in time.`,
          true,
        );
      }
      await waitFor(`call:${id}`, Math.min(1_000, deadline - Date.now()), p.signal);
    }
  } finally {
    await db.delete(relayCall).where(eq(relayCall.id, id)).catch(() => undefined);
  }
}

// ---------- the CLI's side ----------

export type ClaimedCall = { id: string; server: string; tool: string; arguments: Record<string, unknown> };

async function claim(deviceId: string): Promise<ClaimedCall[]> {
  const res = await db.execute(sql`
    update relay_call set status = 'claimed', claimed_at = now()
    where id in (
      select id from relay_call
      where device_id = ${deviceId} and status = 'pending'
      order by created_at
      limit ${MAX_CLAIM}
      for update skip locked
    )
    returning id, server, tool, arguments`);
  return (res.rows as { id: string; server: string; tool: string; arguments: { ciphertext: string; iv: string; tag: string } }[]).map((r) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(decryptCredential(r.arguments));
    } catch {
      // A row that can't be read is answered as an error by the CLI's
      // server ("missing arguments"), never dropped silently.
    }
    return { id: r.id, server: r.server, tool: r.tool, arguments: args };
  });
}

// A long-poll: returns as soon as there are calls for this computer, or
// empty after `holdMs`.
export async function pollCalls(deviceId: string, holdMs = POLL_HOLD_MS, signal?: AbortSignal): Promise<ClaimedCall[]> {
  await touch(deviceId);
  // Calls nobody collected (the executor gave up and its delete failed).
  await db.delete(relayCall).where(and(eq(relayCall.deviceId, deviceId), lt(relayCall.createdAt, new Date(Date.now() - 10 * 60_000))));
  const deadline = Date.now() + holdMs;
  for (;;) {
    const calls = await claim(deviceId);
    if (calls.length || Date.now() >= deadline || signal?.aborted) {
      await touch(deviceId);
      return calls;
    }
    await waitFor(`device:${deviceId}`, Math.min(1_000, deadline - Date.now()), signal);
  }
}

// The computer's answer to one call: either the MCP tools/call result or
// an error the CLI met (server not running, unknown server).
export async function finishRelayCall(
  deviceId: string,
  callId: string,
  answer: { result?: unknown; error?: string },
): Promise<boolean> {
  const out =
    typeof answer.error === "string"
      ? { ok: false, text: answer.error.slice(0, 8_000) || "The computer reported an error." }
      : toolCallOutput(answer.result && typeof answer.result === "object" ? (answer.result as Record<string, unknown>) : {});
  const res = await db
    .update(relayCall)
    .set({ status: "done", result: out, finishedAt: new Date() })
    .where(and(eq(relayCall.id, callId), eq(relayCall.deviceId, deviceId), eq(relayCall.status, "claimed")))
    .returning({ id: relayCall.id });
  bus.emit(`call:${callId}`);
  return res.length > 0;
}

// Devices of these ids that are online now.
export async function onlineDevices(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db.select().from(cliDevice).where(inArray(cliDevice.id, ids));
  return new Set(rows.filter((r) => isOnline(r)).map((r) => r.id));
}

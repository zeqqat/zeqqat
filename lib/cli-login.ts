// Signing the Zeqqat CLI in, RFC 8628 style: the CLI asks for a code
// (POST /api/cli/login), shows the person a short user code and opens
// /oauth/device?code=..., where they sign in, pick the workspace and
// approve. Meanwhile the CLI polls (POST /api/cli/login/poll) with its
// device code; once approved, the poll mints the device token and returns it
// once. Only hashes of the device code and the token are kept.

import { randomBytes, randomInt } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db } from "../db";
import { cliDevice, cliLogin } from "../db/schema";
import { newId } from "./id";
import { newDeviceToken, sha256, tokenHint } from "./local-relay";

export const LOGIN_TTL_MS = 10 * 60_000;
export const LOGIN_INTERVAL_S = 3;

// No 0/O, 1/I/L, so a code read off a screen types back right.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newUserCode(): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

// What a person typed, tidied: case, spaces and a missing dash forgiven.
export function normalizeUserCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length !== 8 || [...s].some((c) => !ALPHABET.includes(c))) return null;
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export function cleanDeviceName(raw: unknown): string {
  const s = typeof raw === "string" ? raw.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 60) : "";
  return s || "computer";
}

export async function startLogin(deviceName: string) {
  const deviceCode = randomBytes(32).toString("base64url");
  const userCode = newUserCode();
  await db.insert(cliLogin).values({
    id: newId(),
    deviceCodeHash: sha256(deviceCode),
    userCode,
    deviceName,
    expiresAt: new Date(Date.now() + LOGIN_TTL_MS),
  });
  return { deviceCode, userCode };
}

export async function loginByUserCode(userCode: string) {
  return (
    (await db.query.cliLogin.findFirst({
      where: and(eq(cliLogin.userCode, userCode), gt(cliLogin.expiresAt, new Date())),
    })) ?? null
  );
}

export type PollAnswer =
  | { status: "pending" | "denied" | "expired" }
  | { status: "approved"; token: string; device: { id: string; name: string } };

// One poll. The token is minted here, the one time the approved login is
// collected, so it never sits in the database.
export async function pollLogin(deviceCode: string, extra: { cliVersion?: string; platform?: string }): Promise<PollAnswer> {
  const row = await db.query.cliLogin.findFirst({ where: eq(cliLogin.deviceCodeHash, sha256(deviceCode)) });
  if (!row || row.status === "claimed") return { status: "expired" };
  if (row.expiresAt.getTime() < Date.now()) return { status: "expired" };
  if (row.status === "denied") return { status: "denied" };
  if (row.status !== "approved" || !row.userId || !row.workspaceId) return { status: "pending" };

  const ws = await db.query.workspace.findFirst({ where: (w, { eq: e }) => e(w.id, row.workspaceId!) });
  if (!ws) return { status: "expired" };
  const token = newDeviceToken();
  const id = newId();
  const claimed = await db.transaction(async (tx) => {
    const [won] = await tx
      .update(cliLogin)
      .set({ status: "claimed" })
      .where(and(eq(cliLogin.id, row.id), eq(cliLogin.status, "approved")))
      .returning({ id: cliLogin.id });
    if (!won) return false;
    await tx.insert(cliDevice).values({
      id,
      organizationId: ws.organizationId,
      workspaceId: ws.id,
      userId: row.userId,
      name: row.deviceName,
      tokenHash: sha256(token),
      tokenHint: tokenHint(token),
      cliVersion: extra.cliVersion?.slice(0, 40) ?? null,
      platform: extra.platform?.slice(0, 40) ?? null,
    });
    await tx.update(cliLogin).set({ deviceId: id }).where(eq(cliLogin.id, row.id));
    return true;
  });
  if (!claimed) return { status: "expired" };
  return { status: "approved", token, device: { id, name: row.deviceName } };
}

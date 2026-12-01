// Anonymous install telemetry: how many self-hosted installs are running,
// and on which versions. Nothing else.
//
// A self-hosted install pings when it begins starting (before the database
// is touched), again once it is up, and once a day after that. If startup
// fails (database unreachable, migrations failed) it says so instead, with
// which step failed, so installs that never come up are counted too.
// A ping is { installId, version, stage, failedStep? } and nothing else.
//
// installId identifies the install, not a person. A new install derives it
// from a one-way hash of its own BETTER_AUTH_SECRET (or DATABASE_URL), so
// the "starting" ping has the same id before the database exists; it is
// then kept in install_identity. Installs made before this keep the random
// id already stored there. No IP address, hostname, user, email, instance,
// connection or call data is ever sent, and the receiver stores no IP.
//
// Turn it off with ZEQQAT_TELEMETRY=0 (or DO_NOT_TRACK=1). The hosted
// zeqqat.com never sends pings; it is the one that receives them.

import { createHash } from "node:crypto";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { installIdentity } from "../db/schema";
import { APP_VERSION } from "./version";

export const DEFAULT_TELEMETRY_URL = "https://zeqqat.com/api/telemetry";
export const PING_INTERVAL_MS = 24 * 60 * 60 * 1000;
const PING_TIMEOUT_MS = 5_000;

// Exactly what a ping may contain. The receiver rejects anything else.
// stage is missing on pings from versions before 0.9.12; those mean "ready".
export const PING_STAGES = ["starting", "ready", "failed"] as const;
export const FAILED_STEPS = ["database", "migrations", "startup"] as const;
export type PingStage = (typeof PING_STAGES)[number];
export type FailedStep = (typeof FAILED_STEPS)[number];

export const pingSchema = z
  .object({
    installId: z.uuid(),
    version: z.string().regex(/^[0-9A-Za-z.+-]{1,32}$/),
    stage: z.enum(PING_STAGES).optional(),
    failedStep: z.enum(FAILED_STEPS).optional(),
  })
  .strict()
  .refine((p) => (p.stage === "failed") === (p.failedStep !== undefined), {
    message: "failedStep goes with stage failed, and only then",
  });

export type Ping = z.infer<typeof pingSchema>;

type Env = Record<string, string | undefined>;

const OFF = new Set(["0", "false", "off", "no"]);

// Whether this install should send pings. Off for the hosted edition (it
// receives them), outside production (dev servers and tests), without a
// secret or database to derive the install id from, and when the operator
// opted out.
export function telemetryEnabled(env: Env = process.env): boolean {
  if (OFF.has((env.ZEQQAT_TELEMETRY ?? "").trim().toLowerCase())) return false;
  if ((env.DO_NOT_TRACK ?? "").trim() === "1") return false;
  if (env.ZEQQAT_EDITION === "cloud") return false;
  if (env.NODE_ENV !== "production") return false;
  if (!idSource(env)) return false;
  return true;
}

export function telemetryUrl(env: Env = process.env): string {
  return env.ZEQQAT_TELEMETRY_URL?.trim() || DEFAULT_TELEMETRY_URL;
}

function idSource(env: Env): string | undefined {
  return env.BETTER_AUTH_SECRET?.trim() || env.DATABASE_URL?.trim() || undefined;
}

// A stable id that needs no database: a one-way hash of the install's own
// secret, shaped as a UUID (version 8, "custom"). The secret can't be
// recovered from it.
export function derivedInstallId(env: Env = process.env): string | null {
  const source = idSource(env);
  if (!source) return null;
  const b = createHash("sha256").update(`zeqqat-install-id:${source}`).digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x80;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// The install's id: the oldest install_identity row, created on first start
// from the derived id. Concurrent replicas may each insert one; every
// replica then reads the same oldest row. Without a working database (or
// before migrations made the table) it is the derived id.
async function installId(): Promise<string | null> {
  const derived = derivedInstallId();
  try {
    const [existing] = await db.select({ id: installIdentity.id }).from(installIdentity).orderBy(asc(installIdentity.createdAt)).limit(1);
    if (existing) return existing.id;
    if (!derived) return null;
    await db.insert(installIdentity).values({ id: derived }).onConflictDoNothing();
    const [row] = await db.select({ id: installIdentity.id }).from(installIdentity).orderBy(asc(installIdentity.createdAt)).limit(1);
    return row?.id ?? derived;
  } catch {
    return derived;
  }
}

async function sendPing(url: string, ping: Ping): Promise<void> {
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ping),
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
  } catch {
    // Offline, blocked or zeqqat.com down: never the install's problem.
  }
}

const ID_LOOKUP_TIMEOUT_MS = 2_000;

// The first ping, before startup can fail. Uses the stored id when the
// database answers quickly, else the derived one. Run it without awaiting:
// it never throws and never holds startup back. The receiver never lets a
// "starting" ping overwrite a status, so arriving late is harmless.
export async function pingStarting(): Promise<void> {
  if (!telemetryEnabled()) return;
  try {
    const id = await Promise.race([
      installId(),
      new Promise<string | null>((r) => setTimeout(() => r(derivedInstallId()), ID_LOOKUP_TIMEOUT_MS).unref()),
    ]);
    if (!id) return;
    console.log("[zeqqat] sending an anonymous install ping (id, version and startup stage only). Set ZEQQAT_TELEMETRY=0 to turn it off.");
    await sendPing(telemetryUrl(), { installId: id, version: APP_VERSION, stage: "starting" });
  } catch {
    // never the install's problem
  }
}

let started = false;

// Called once on server start (instrumentation.ts), after migrations: says
// the install is up (or which startup step failed), then repeats daily.
// Never throws and never delays startup.
export async function startTelemetry(failedStep?: FailedStep): Promise<void> {
  if (started || !telemetryEnabled()) return;
  started = true;
  try {
    const id = await installId();
    if (!id) return;
    const ping: Ping = failedStep
      ? { installId: id, version: APP_VERSION, stage: "failed", failedStep }
      : { installId: id, version: APP_VERSION, stage: "ready" };
    const url = telemetryUrl();
    await sendPing(url, ping);
    setInterval(() => void sendPing(url, ping), PING_INTERVAL_MS).unref();
  } catch (err) {
    console.error("[zeqqat] install telemetry could not start:", err);
  }
}

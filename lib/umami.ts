import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import { oauthClient, user as userTable } from "../db/schema";

// zeqqat.com's own Umami, from the server. Only zeqqat.com sets
// UMAMI_SCRIPT_URL and UMAMI_WEBSITE_ID, so a self-hosted install never
// sends anything. Analytics never breaks or slows a tool call: every failure
// here is swallowed, and the caller doesn't wait for it.

function umamiConfig(): { origin: string; websiteId: string } | null {
  const src = process.env.UMAMI_SCRIPT_URL?.trim();
  const websiteId = process.env.UMAMI_WEBSITE_ID?.trim();
  if (!src || !websiteId) return null;
  try {
    return { origin: new URL(src).origin, websiteId };
  } catch {
    return null;
  }
}

/** The Umami script's origin, e.g. https://analytics.zeqqat.com, or null. */
export function umamiOrigin(): string | null {
  return umamiConfig()?.origin ?? null;
}

/**
 * The id Umami knows a signed-in person by: a hash of their account id, so
 * the browser's sessions and the server's events line up without Umami ever
 * holding the account id, a name or an email. Umami keeps up to 50
 * characters.
 */
export function umamiDistinctId(userId: string): string {
  return createHash("sha256").update(`zeqqat-umami:${userId}`).digest("hex").slice(0, 32);
}

/**
 * Send one event to Umami's collect endpoint. The user agent is a browser's,
 * because Umami drops anything that looks like a bot; browser, os and device
 * say plainly that the server sent it.
 */
export async function sendServerEvent(event: { name: string; url: string; distinctId?: string; data?: Record<string, string> }): Promise<boolean> {
  const cfg = umamiConfig();
  if (!cfg) return false;
  let hostname = "zeqqat.com";
  try {
    hostname = new URL(process.env.ZEQQAT_PUBLIC_URL ?? "").hostname || hostname;
  } catch {}
  try {
    const res = await fetch(`${cfg.origin}/api/send`, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": SERVER_UA },
      body: JSON.stringify({
        type: "event",
        payload: {
          website: cfg.websiteId,
          hostname,
          url: event.url,
          name: event.name,
          data: event.data,
          id: event.distinctId,
          browser: "server",
          os: "server",
          device: "server",
          language: "en",
        },
      }),
      signal: AbortSignal.timeout(5000),
    });
    // Umami answers 200 with {"beep":"boop"} when it drops a request as a
    // bot, so a 2xx alone doesn't mean the event was kept.
    const body = await res.text().catch(() => "");
    let dropped = false;
    try {
      dropped = (JSON.parse(body) as { beep?: unknown } | null)?.beep !== undefined;
    } catch {}
    if (!res.ok || dropped) {
      console.warn(`[umami] ${event.name} not recorded: HTTP ${res.status}${dropped ? " (dropped as a bot)" : ""}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[umami] ${event.name} not sent: ${err instanceof Error ? err.message : "error"}`);
    return false;
  }
}

const SERVER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// People already reported in this process, so a busy MCP URL doesn't hit the
// database on every call. The column is the real record.
const reported = new Set<string>();
// After a send that failed, wait this long before trying again for that
// person, so an Umami outage doesn't cost a request on every call.
const RETRY_AFTER_MS = 10 * 60 * 1000;
const retryAt = new Map<string, number>();

/**
 * The person's first tool call that worked: the moment Zeqqat did its job
 * for them. Sent once per account, ever. The column is claimed atomically
 * first, so two processes can't both send it; if the send then fails, the
 * claim is undone and a later call that works tries again.
 */
export async function reportFirstToolCall(call: { userId: string | null; oauthClientId: string | null; integration: string; kind: string }): Promise<void> {
  const userId = call.userId;
  if (!userId || reported.has(userId) || !umamiConfig()) return;
  if ((retryAt.get(userId) ?? 0) > Date.now()) return;
  reported.add(userId);
  let claimedAt: Date | null = null;
  try {
    claimedAt = new Date();
    const won = await db
      .update(userTable)
      .set({ firstToolCallReportedAt: claimedAt })
      .where(and(eq(userTable.id, userId), isNull(userTable.firstToolCallReportedAt)))
      .returning({ id: userTable.id });
    if (won.length === 0) return;
    let aiClient = "unknown";
    if (call.oauthClientId) {
      const c = await db.query.oauthClient.findFirst({ columns: { clientName: true }, where: eq(oauthClient.id, call.oauthClientId) });
      if (c?.clientName) aiClient = c.clientName.slice(0, 100);
    }
    const sent = await sendServerEvent({
      name: "first_tool_call",
      url: "/mcp",
      distinctId: umamiDistinctId(userId),
      data: { integration: call.integration.slice(0, 100), kind: call.kind, ai_client: aiClient },
    });
    if (sent) {
      retryAt.delete(userId);
      return;
    }
  } catch {
    // fall through: undo the claim below
  }
  // Not sent: give the claim back so a later call that works tries again.
  reported.delete(userId);
  retryAt.set(userId, Date.now() + RETRY_AFTER_MS);
  if (!claimedAt) return;
  try {
    await db
      .update(userTable)
      .set({ firstToolCallReportedAt: null })
      .where(and(eq(userTable.id, userId), eq(userTable.firstToolCallReportedAt, claimedAt)));
  } catch {}
}

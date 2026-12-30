// What YouTube's API rules ask of anyone who keeps its data
// (developers.google.com/youtube/terms/developer-policies, III.D and III.E.4):
// what came from someone's channel goes after 30 days, and at once when they
// disconnect it, and disconnecting takes the sign-in back at Google too.
//
// Activity keeps that a tool was called, when, by whom and with what inputs
// (the person's own); only what YouTube answered goes. A loop keeps its KPI:
// numbers may stay for as long as the channel is connected.
import { and, eq, inArray, isNotNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "../db";
import { apiEndpoint, callLog, instance, integration, loop, loopLap, workflowRun, workflowStepRun } from "../db/schema";
import { decryptCredential } from "./crypto";
import { decodeOAuthCredential, type OAuthCredential } from "./mcp-oauth";
import { YOUTUBE_SLUG } from "./oauth-apps";

export const KEEP_DAYS = 30;
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

const isYoutube = and(eq(integration.slug, YOUTUBE_SLUG), eq(integration.official, true));

// `ids`: only what came through these instances, whatever its age. Without
// it: everything older than KEEP_DAYS.
export async function forgetYoutubeAnswers(ids?: string[]): Promise<void> {
  const tools = db.select({ id: apiEndpoint.id }).from(apiEndpoint).innerJoin(integration, eq(integration.id, apiEndpoint.integrationId)).where(isYoutube);
  const which = and(
    inArray(callLog.apiEndpointId, tools),
    ids ? inArray(callLog.instanceId, ids) : lt(callLog.createdAt, sql`now() - make_interval(days => ${KEEP_DAYS})`),
  );
  // Laps first: which ones used YouTube is read from the calls. One that is
  // still open needs what its steps kept, and goes on the next round.
  const laps = db.selectDistinct({ id: callLog.loopLapId }).from(callLog).where(and(which, isNotNull(callLog.loopLapId)));
  const closed = db.select({ id: loopLap.id }).from(loopLap).where(and(inArray(loopLap.id, laps), ne(loopLap.status, "running")));
  await db
    .update(workflowStepRun)
    .set({ output: null, preview: null })
    .where(and(or(isNotNull(workflowStepRun.output), isNotNull(workflowStepRun.preview)), inArray(workflowStepRun.runId, db.select({ id: workflowRun.id }).from(workflowRun).where(inArray(workflowRun.lapId, closed)))));
  await db.update(workflowRun).set({ scope: {} }).where(and(inArray(workflowRun.lapId, closed), sql`${workflowRun.scope} <> '{}'::jsonb`));
  await db.update(loopLap).set({ steps: {} }).where(and(inArray(loopLap.id, closed), sql`${loopLap.steps} <> '{}'::jsonb`));
  if (ids) {
    const loops = db.select({ id: loop.id }).from(loop).where(sql`${loop.definition}->'kpi'->'read'->>'calls' like ${`%/${YOUTUBE_SLUG}%`}`);
    await db.update(loopLap).set({ kpiValue: null, kpiNote: null }).where(and(inArray(loopLap.id, laps), inArray(loopLap.loopId, loops)));
  }
  await db.update(callLog).set({ responseBody: null }).where(and(which, isNotNull(callLog.responseBody)));
}

type Held = { id: string; slug: string; official: boolean; credential: OAuthCredential | null };

async function signIns(organizationId: string): Promise<Held[]> {
  const rows = await db
    .select({ id: instance.id, slug: integration.slug, official: integration.official, credential: instance.credential })
    .from(instance)
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .where(eq(instance.organizationId, organizationId));
  return rows.map((r) => {
    try {
      return { ...r, credential: decodeOAuthCredential(decryptCredential(r.credential)) };
    } catch {
      return { ...r, credential: null };
    }
  });
}

// Which sign-ins to take back at Google when `ids` go. Google takes back all
// a person gave an app at once, so one that something else here still uses
// stays: the same channel on another instance, or Google Analytics or Search
// Console, which may be the same Google account.
export function toRevoke(all: Held[], ids: string[]): string[] {
  const staying = all.filter((h) => !ids.includes(h.id) && h.credential);
  if (staying.some((h) => h.credential!.provider === "google")) return [];
  return all
    .filter((h) => ids.includes(h.id) && h.official && h.slug === YOUTUBE_SLUG && h.credential?.provider === "youtube")
    .filter((h) => !staying.some((s) => s.credential!.provider === "youtube" && s.credential!.account?.some((a) => h.credential!.account?.includes(a))))
    .map((h) => h.credential!.refreshToken ?? h.credential!.accessToken);
}

// Before instances are disconnected. Returns what to do once they are: a sign-in
// Google couldn't be told about must not keep the instance there.
export async function beforeDelete(organizationId: string, ids: string[]): Promise<() => Promise<void>> {
  const [any] = await db
    .select({ id: instance.id })
    .from(instance)
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .where(and(eq(instance.organizationId, organizationId), inArray(instance.id, ids), isYoutube))
    .limit(1);
  if (!any) return async () => {};
  const tokens = toRevoke(await signIns(organizationId), ids);
  await forgetYoutubeAnswers(ids);
  return async () => {
    for (const token of tokens) {
      const res = await fetch(REVOKE_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      // 400: it had already ended.
      if (!res || (!res.ok && res.status !== 400)) console.error(`[zeqqat] Google didn't take back a YouTube sign-in (${res ? `HTTP ${res.status}` : "no answer"})`);
    }
  };
}

export function startYoutubeCleanup() {
  const clean = () => void forgetYoutubeAnswers().catch((err) => console.error("[zeqqat] deleting old YouTube answers failed:", err));
  clean();
  setInterval(clean, 24 * 60 * 60 * 1000).unref();
}

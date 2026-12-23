import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db } from "../../db";
import { apiEndpoint, callLog, instance, integration, workspace } from "../../db/schema";
import { sentByStatus } from "../executor";
import { REDACTED, scrubSecrets } from "../scrub";

// What a lap changed in the user's apps: every call that wasn't a read, by
// a workflow or by the agent while the lap was open, with what was sent,
// where and what came back. Read from the same log Activity shows
// (call_log), so the two never disagree. Secrets are left out.

export type LapChange = {
  id: string;
  at: string; // ISO
  tool: string; // save_report
  app: string; // OpenSEO
  on: string | null; // the instance's name
  kind: string;
  state: "done" | "failed" | "blocked" | "unclear" | "running";
  gist: string | null; // title: "Top pages"
  sent: unknown;
  got: unknown;
  error: string | null;
  workspaceSlug: string;
};

const LONG = 1500;

// Keeps a page or an answer readable: a long text (a report's HTML) is cut,
// and says so. The whole call is in Activity.
export function shorten(v: unknown, max = LONG): unknown {
  if (typeof v === "string") return v.length > max ? `${v.slice(0, max)}... (${v.length.toLocaleString("en-US")} characters)` : v;
  if (Array.isArray(v)) return v.map((x) => shorten(x, max));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shorten(x, max)]));
  return v;
}

// One line on what was sent: the short values that aren't ids.
export function gistOf(sent: unknown): string | null {
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return null;
  const parts: string[] = [];
  for (const [k, v] of Object.entries(sent)) {
    if (/(^id|Id|_id|Ids)$/.test(k)) continue;
    const list = Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string") ? v.join(", ") : null;
    const s = list ?? (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : typeof v === "number" || typeof v === "boolean" ? String(v) : null);
    if (!s || s.startsWith("<") || s.includes(REDACTED)) continue;
    parts.push(`${k}: ${s.length > 90 ? `${s.slice(0, 90)}...` : s}`);
    if (parts.length === 2) break;
  }
  return parts.join(" · ") || null;
}

export function changeState(outcome: string, httpStatus: number | null): LapChange["state"] {
  if (outcome === "ok") return "done";
  if (outcome === "blocked" || outcome === "running") return outcome;
  return httpStatus !== null && sentByStatus(httpStatus) === "maybe" ? "unclear" : "failed";
}

// `workspaceIds`: the workspaces whose calls the reader may see, the same
// rule as Activity.
export async function lapChanges(lapIds: string[], workspaceIds: string[]): Promise<Map<string, LapChange[]>> {
  const out = new Map<string, LapChange[]>();
  if (!lapIds.length || !workspaceIds.length) return out;
  const rows = await db
    .select({
      lapId: callLog.loopLapId,
      id: callLog.id,
      at: callLog.createdAt,
      tool: apiEndpoint.name,
      kind: apiEndpoint.kind,
      app: integration.name,
      loggedAlias: callLog.instanceAlias,
      alias: instance.alias,
      outcome: callLog.outcome,
      httpStatus: callLog.httpStatus,
      sent: callLog.requestArgs,
      got: callLog.responseBody,
      error: callLog.errorMessage,
      workspaceSlug: workspace.slug,
    })
    .from(callLog)
    .innerJoin(apiEndpoint, eq(apiEndpoint.id, callLog.apiEndpointId))
    .innerJoin(integration, eq(integration.id, apiEndpoint.integrationId))
    .innerJoin(workspace, eq(workspace.id, callLog.workspaceId))
    .leftJoin(instance, eq(instance.id, callLog.instanceId))
    .where(and(inArray(callLog.loopLapId, lapIds), inArray(callLog.workspaceId, workspaceIds), ne(apiEndpoint.kind, "read")))
    .orderBy(asc(callLog.createdAt));
  for (const r of rows) {
    const sent = shorten(scrubSecrets(r.sent));
    const list = out.get(r.lapId!) ?? [];
    list.push({
      id: r.id,
      at: r.at.toISOString(),
      tool: r.tool,
      app: r.app,
      on: r.loggedAlias ?? r.alias,
      kind: r.kind,
      state: changeState(r.outcome, r.httpStatus),
      gist: gistOf(sent),
      sent,
      got: shorten(scrubSecrets(r.got)),
      error: r.error ? scrubSecrets(r.error) : null,
      workspaceSlug: r.workspaceSlug,
    });
    out.set(r.lapId!, list);
  }
  return out;
}

const SAID: Record<LapChange["state"], string> = { done: "done", failed: "failed", blocked: "blocked, not sent", unclear: "unclear, may have gone through", running: "still running" };

// The same, short, for the agent to tell the user.
export function changeLine(c: LapChange): string {
  return `${c.tool} in ${c.app}${c.on ? ` "${c.on}"` : ""}${c.gist ? ` (${c.gist})` : ""}: ${SAID[c.state]}`;
}

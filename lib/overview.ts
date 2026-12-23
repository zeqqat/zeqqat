import { and, desc, eq, gte, inArray, notLike, sql } from "drizzle-orm";
import { db } from "../db";
import { apiEndpoint, callLog, instance, membership, oauthClient, organization, user, workspaceMember } from "../db/schema";

export const REDACTED_MARK = "[redacted by zeqqat]";

// "Today" on the overview is the UTC day, the same window the Activity
// filters use, so a tile's number and the page it opens always agree.
export function startOfToday() {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

// Counts how many values the scrubber replaced: every occurrence of the
// marker in the stored (already scrubbed) responses.
const redactedCount = sql<number>`coalesce(sum(
  (length(${callLog.responseBody}::text) - length(replace(${callLog.responseBody}::text, ${REDACTED_MARK}, '')))
  / length(${REDACTED_MARK})
), 0)`;

// The tiles count calls to the user's apps only. Zeqqat's own tools
// (whoami, search, describe, docs...) are the agent getting its bearings,
// and Activity shows them as lookups that don't count, so the tiles skip
// them too.
export const appCallsOnly = and(notLike(callLog.toolName, "zeqqat\\_%"), notLike(callLog.toolName, "zeqqat-%"));

// One hour of today: every call, and how many of them were blocked or had a
// secret hidden in the answer.
export type HourOfCalls = { all: number; blocked: number; hidden: number };
export type TodayStats = { callsToday: number; blockedToday: number; redactedToday: number; hourly: HourOfCalls[] };

// Today's calls in these workspaces, for the overview tiles: one
// workspace's, or every one of an account the viewer can open.
export async function getTodayStats(workspaceIds: string[]): Promise<TodayStats> {
  const hourly: HourOfCalls[] = Array.from({ length: new Date().getUTCHours() + 1 }, () => ({ all: 0, blocked: 0, hidden: 0 }));
  const out: TodayStats = { callsToday: 0, blockedToday: 0, redactedToday: 0, hourly };
  if (workspaceIds.length === 0) return out;
  const rows = await db
    .select({
      h: sql<number>`extract(hour from ${callLog.createdAt} at time zone 'UTC')::int`,
      calls: sql<number>`count(*)`,
      blocked: sql<number>`count(*) filter (where ${callLog.outcome} = 'blocked')`,
      hidden: sql<number>`count(*) filter (where ${callLog.outcome} <> 'blocked' and position(${REDACTED_MARK} in ${callLog.responseBody}::text) > 0)`,
      redacted: redactedCount,
    })
    .from(callLog)
    .where(and(inArray(callLog.workspaceId, workspaceIds), appCallsOnly, gte(callLog.createdAt, startOfToday())))
    .groupBy(sql`1`);
  for (const r of rows) {
    out.callsToday += Number(r.calls);
    out.blockedToday += Number(r.blocked);
    out.redactedToday += Number(r.redacted);
    const h = hourly[Number(r.h)];
    if (h) Object.assign(h, { all: Number(r.calls), blocked: Number(r.blocked), hidden: Number(r.hidden) });
  }
  return out;
}

// One bucket per UTC hour so far today, oldest first.
function hourBuckets(rows: { h: number; n: number }[]) {
  const hourly = new Array<number>(new Date().getUTCHours() + 1).fill(0);
  for (const r of rows) {
    const h = Number(r.h);
    if (h >= 0 && h < hourly.length) hourly[h] = Number(r.n);
  }
  return hourly;
}

// Calls per UTC hour so far today, for the chart on Activity's "today"
// view. Same window and same calls as the "Calls today" tile that opens it.
export async function getHourlyCallsToday(workspaceId: string) {
  const rows = await db
    .select({
      h: sql<number>`extract(hour from ${callLog.createdAt} at time zone 'UTC')::int`,
      n: sql<number>`count(*)`,
    })
    .from(callLog)
    .where(and(eq(callLog.workspaceId, workspaceId), appCallsOnly, gte(callLog.createdAt, startOfToday())))
    .groupBy(sql`1`);
  return hourBuckets(rows);
}

// Who is in a workspace, as the Members page counts it: org owners (admins
// of every workspace) plus anyone added to this workspace with a role.
export async function listWorkspacePeople(organizationId: string, workspaceId: string) {
  const [owners, added] = await Promise.all([
    db
      .select({ id: user.id, name: user.name, image: user.image, at: membership.createdAt })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .where(and(eq(membership.organizationId, organizationId), eq(membership.role, "owner"))),
    db
      .select({ id: user.id, name: user.name, image: user.image, at: workspaceMember.createdAt })
      .from(workspaceMember)
      .innerJoin(user, eq(user.id, workspaceMember.userId))
      .where(eq(workspaceMember.workspaceId, workspaceId)),
  ]);
  const seen = new Map<string, { name: string; image: string | null }>();
  for (const p of [...owners, ...added].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (!seen.has(p.id)) seen.set(p.id, { name: p.name, image: p.image ?? null });
  }
  return [...seen.values()];
}

// The person a member should ask to connect Dokploy: the first org owner
// (owners are admins of every workspace), else the first workspace admin.
// The username is their personal account's, as shown everywhere else.
export async function firstAdminOf(organizationId: string, workspaceId: string): Promise<{ name: string; username: string | null } | null> {
  const [owners, admins] = await Promise.all([
    db
      .select({ id: user.id, name: user.name, at: membership.createdAt })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .where(and(eq(membership.organizationId, organizationId), eq(membership.role, "owner")))
      .orderBy(membership.createdAt)
      .limit(1),
    db
      .select({ id: user.id, name: user.name, at: workspaceMember.createdAt })
      .from(workspaceMember)
      .innerJoin(user, eq(user.id, workspaceMember.userId))
      .where(and(eq(workspaceMember.workspaceId, workspaceId), eq(workspaceMember.role, "admin")))
      .orderBy(workspaceMember.createdAt)
      .limit(1),
  ]);
  const admin = owners[0] ?? admins[0];
  if (!admin) return null;
  const [personal] = await db
    .select({ slug: organization.slug })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.organizationId))
    .where(and(eq(membership.userId, admin.id), eq(membership.role, "owner"), eq(organization.kind, "personal")))
    .limit(1);
  return { name: admin.name, username: personal?.slug ?? null };
}

export const CALL_SELECT = {
  id: callLog.id,
  toolName: callLog.toolName,
  outcome: callLog.outcome,
  httpStatus: callLog.httpStatus,
  durationMs: callLog.durationMs,
  requestArgs: callLog.requestArgs,
  responseBody: callLog.responseBody,
  errorMessage: callLog.errorMessage,
  createdAt: callLog.createdAt,
  instanceAlias: instance.alias,
  clientName: oauthClient.clientName,
  clientId: oauthClient.clientId,
  kind: apiEndpoint.kind,
};

export async function getRecentCalls(workspaceId: string, limit = 5) {
  return db
    .select(CALL_SELECT)
    .from(callLog)
    .leftJoin(instance, eq(instance.id, callLog.instanceId))
    .leftJoin(oauthClient, eq(oauthClient.id, callLog.oauthClientId))
    .leftJoin(apiEndpoint, eq(apiEndpoint.id, callLog.apiEndpointId))
    .where(eq(callLog.workspaceId, workspaceId))
    .orderBy(desc(callLog.createdAt))
    .limit(limit);
}

import { and, eq, gte, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import { db } from "../db";
import { agentRequest, callLog, connection, connectionMember, oauthClient, oauthGrant, oauthToken, organization, user, workspace } from "../db/schema";
import { liveGrant, recordAgentEvent } from "./agent-live";
import { connectionUrl } from "./connections";
import { appCallsOnly } from "./overview";
import { agentName } from "../components/Marks";
import { agentsInside, isHarness } from "./harness";
import { agentHost } from "./permissions";
import { onlyWording, staleAgents } from "./tools-changed";
import type { UserWorkspace } from "./workspace";

// The Agents pages (<ws>/agents, /<username>/agents and one agent's page).
// An agent here is one person's agent (Claude, Cursor...) signed in through
// one MCP URL: the same Claude on two MCP URLs is two agents, because each
// URL gives it different access. Workspace admins see everyone's agents;
// everyone else sees only their own.

export type AgentUsage = { days: number[]; hours: number[] };

// One agent inside a harness (lib/harness.ts), by the name it gives itself.
export type InsideAgent = { app: string; version: string | null; usage: AgentUsage };

export type AgentItem = {
  id: string; // the newest grant's id; the page is <ws>/agents/<id>
  host: string; // verified host (CIMD) or the name it registered with
  clientId: string;
  person: { userId: string; name: string; username: string | null; image: string | null };
  url: { id: string; name: string; shortId: string; url: string; prefix: string };
  workspace: { id: string; name: string; slug: string };
  since: string; // ISO, first sign-in through this URL
  lastCall: string | null; // ISO
  stale: boolean;
  usage: AgentUsage;
  // Any sign of life (a request or a token refresh): an estimate, since
  // agents only call when someone uses them.
  lastSeen: string | null; // ISO
  // What the agent said about itself when it last connected (initialize).
  app: { name: string | null; version: string | null; protocol: string | null };
  harness: boolean;
  inside: InsideAgent[];
  // Internal, for queries; not shown.
  oauthClientId: string; // the registration it used last
  oauthClientIds: string[]; // every registration of this agent here
  grantIds: string[];
};

const noUsage = (): AgentUsage => ({ days: Array(30).fill(0), hours: Array(24).fill(0) });

const dayStart = (d = new Date()) => {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
};

export async function listAgents(viewerId: string, workspaces: Pick<UserWorkspace, "workspaceId" | "wsRole">[]): Promise<AgentItem[]> {
  if (workspaces.length === 0) return [];
  const admin = workspaces.filter((w) => w.wsRole === "admin").map((w) => w.workspaceId);
  const own = workspaces.filter((w) => w.wsRole !== "admin").map((w) => w.workspaceId);
  const scope = sql`(${admin.length ? inArray(oauthGrant.workspaceId, admin) : sql`false`} or (${own.length ? inArray(oauthGrant.workspaceId, own) : sql`false`} and ${eq(oauthGrant.userId, viewerId)}))`;

  const rows = await db
    .select({
      grantId: oauthGrant.id,
      createdAt: oauthGrant.createdAt,
      userId: user.id,
      name: user.name,
      image: user.image,
      oauthClientId: oauthClient.id,
      clientId: oauthClient.clientId,
      clientName: oauthClient.clientName,
      connId: connection.id,
      connName: connection.name,
      shortId: connection.shortId,
      orgSlug: organization.slug,
      wsId: workspace.id,
      wsName: workspace.name,
      wsSlug: workspace.slug,
      lastSeenAt: oauthGrant.lastSeenAt,
      clientApp: oauthGrant.clientApp,
      clientAppVersion: oauthGrant.clientAppVersion,
      protocolVersion: oauthGrant.protocolVersion,
      apps: oauthGrant.apps,
    })
    .from(oauthGrant)
    .innerJoin(user, eq(user.id, oauthGrant.userId))
    .innerJoin(oauthClient, eq(oauthClient.id, oauthGrant.oauthClientId))
    .innerJoin(connection, eq(connection.id, oauthGrant.connectionId))
    .innerJoin(organization, eq(organization.id, connection.organizationId))
    .innerJoin(workspace, eq(workspace.id, oauthGrant.workspaceId))
    .where(and(scope, liveGrant, isNull(connection.deletedAt)))
    .orderBy(oauthGrant.createdAt);
  if (rows.length === 0) return [];

  const userIds = [...new Set(rows.map((r) => r.userId))];
  const handles = await db
    .select({ userId: organization.ownerUserId, slug: organization.slug })
    .from(organization)
    .where(and(eq(organization.kind, "personal"), inArray(organization.ownerUserId, userIds)));

  // One agent per MCP URL + person + agent host: an agent that registered
  // again when it reconnected (ChatGPT) counts once, shown by its newest
  // registration.
  const byKey = new Map<string, AgentItem>();
  const addInside = (it: AgentItem, apps: (typeof rows)[number]["apps"]) => {
    for (const app of agentsInside(it.host, Object.keys(apps ?? {}))) {
      const had = it.inside.find((x) => agentName(x.app) === agentName(app));
      if (had) had.version = apps![app].version ?? had.version;
      else it.inside.push({ app, version: apps![app].version, usage: noUsage() });
    }
  };
  const keyFor = new Map<string, string>(); // conn:user:oauthClient -> card key
  for (const r of rows) {
    const host = agentHost(r.clientId, r.clientName);
    const key = `${r.connId}:${r.userId}:${host}`;
    keyFor.set(`${r.connId}:${r.userId}:${r.oauthClientId}`, key);
    const seen = r.lastSeenAt?.toISOString() ?? null;
    const had = byKey.get(key);
    if (had) {
      had.id = r.grantId; // newest grant wins the page id
      had.grantIds.push(r.grantId);
      if (!had.oauthClientIds.includes(r.oauthClientId)) had.oauthClientIds.push(r.oauthClientId);
      had.oauthClientId = r.oauthClientId;
      had.clientId = r.clientId;
      if (seen && (!had.lastSeen || seen > had.lastSeen)) had.lastSeen = seen;
      if (r.clientApp || r.protocolVersion) had.app = { name: r.clientApp, version: r.clientAppVersion, protocol: r.protocolVersion };
      addInside(had, r.apps);
      continue;
    }
    const url = connectionUrl(r.orgSlug, r.connName, r.shortId);
    const item: AgentItem = {
      id: r.grantId,
      host,
      clientId: r.clientId,
      person: { userId: r.userId, name: r.name, username: handles.find((h) => h.userId === r.userId)?.slug ?? null, image: r.image },
      url: { id: r.connId, name: r.connName, shortId: r.shortId, url, prefix: url.slice(0, url.length - `${r.connName}/${r.shortId}`.length) },
      workspace: { id: r.wsId, name: r.wsName, slug: r.wsSlug },
      since: r.createdAt.toISOString(),
      lastCall: null,
      stale: false,
      usage: noUsage(),
      lastSeen: seen,
      app: { name: r.clientApp, version: r.clientAppVersion, protocol: r.protocolVersion },
      harness: isHarness(host),
      inside: [],
      oauthClientId: r.oauthClientId,
      oauthClientIds: [r.oauthClientId],
      grantIds: [r.grantId],
    };
    addInside(item, r.apps);
    byKey.set(key, item);
  }
  const items = [...byKey.values()];

  // Calls to apps per agent: 30 UTC days and today's hours, and the last call
  // of any kind.
  const connIds = [...new Set(items.map((i) => i.url.id))];
  const today = dayStart();
  const from = new Date(today.getTime() - 29 * 86_400_000);
  const inScope = and(inArray(callLog.connectionId, connIds), inArray(callLog.userId, userIds));
  const keyOf = sql<string>`${callLog.connectionId} || ':' || ${callLog.userId} || ':' || ${callLog.oauthClientId}`;
  const [dayRows, hourRows, lastRows, stale] = await Promise.all([
    db
      .select({ k: keyOf, day: sql<string>`to_char(date_trunc('day', ${callLog.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` })
      .from(callLog)
      .where(and(inScope, appCallsOnly, gte(callLog.createdAt, from)))
      .groupBy(sql`1`, sql`2`),
    db
      .select({ k: keyOf, hour: sql<number>`extract(hour from ${callLog.createdAt} at time zone 'UTC')::int`, n: sql<number>`count(*)::int` })
      .from(callLog)
      .where(and(inScope, appCallsOnly, gte(callLog.createdAt, today)))
      .groupBy(sql`1`, sql`2`),
    db.select({ k: keyOf, at: max(callLog.createdAt) }).from(callLog).where(inScope).groupBy(sql`1`),
    staleAgents({}),
  ]);
  for (const r of dayRows) {
    const u = byKey.get(keyFor.get(r.k) ?? "")?.usage;
    const i = 29 - Math.round((today.getTime() - new Date(`${r.day}T00:00:00Z`).getTime()) / 86_400_000);
    if (u && i >= 0 && i < 30) u.days[i] += r.n;
  }
  for (const r of hourRows) {
    const u = byKey.get(keyFor.get(r.k) ?? "")?.usage;
    if (u && r.hour >= 0 && r.hour < 24) u.hours[r.hour] += r.n;
  }
  // The same counts for each agent inside a harness, from the name on the
  // request its calls belong to.
  if (items.some((i) => i.inside.length > 0)) {
    const hour = sql<string>`to_char(date_trunc('hour', ${callLog.createdAt} at time zone 'UTC'), 'YYYY-MM-DD"T"HH24')`;
    const insideRows = await db
      .select({ k: keyOf, app: agentRequest.clientApp, hour, n: sql<number>`count(*)::int` })
      .from(callLog)
      .innerJoin(agentRequest, eq(agentRequest.id, callLog.requestId))
      .where(and(inScope, appCallsOnly, isNotNull(agentRequest.clientApp), gte(callLog.createdAt, from)))
      .groupBy(sql`1`, sql`2`, sql`3`);
    for (const r of insideRows) {
      const u = byKey.get(keyFor.get(r.k) ?? "")?.inside.find((x) => agentName(x.app) === agentName(r.app!))?.usage;
      const i = 29 - Math.round((today.getTime() - new Date(`${r.hour.slice(0, 10)}T00:00:00Z`).getTime()) / 86_400_000);
      if (!u || i < 0 || i > 29) continue;
      u.days[i] += r.n;
      if (i === 29) u.hours[Number(r.hour.slice(11))] += r.n;
    }
  }
  for (const r of lastRows) {
    const it = byKey.get(keyFor.get(r.k) ?? "");
    if (it && r.at && (!it.lastCall || r.at.toISOString() > it.lastCall)) it.lastCall = r.at.toISOString();
  }
  for (const s of stale) {
    // Only descriptions changed: nothing to fix, so not flagged.
    const it = byKey.get(`${s.connectionId}:${s.userId}:${s.host}`);
    if (it && !onlyWording(s.diff)) it.stale = true;
  }
  for (const it of items) if (it.lastCall && (!it.lastSeen || it.lastCall > it.lastSeen)) it.lastSeen = it.lastCall;

  const week = (i: { usage: AgentUsage }) => i.usage.days.slice(23).reduce((a, b) => a + b, 0);
  for (const it of items) it.inside.sort((a, b) => week(b) - week(a) || agentName(a.app).localeCompare(agentName(b.app)));
  return items.sort((a, b) => week(b) - week(a) || (b.lastCall ?? b.since).localeCompare(a.lastCall ?? a.since));
}

// One agent, by any of its grant ids, if the viewer may see it.
export async function getAgent(viewerId: string, ws: Pick<UserWorkspace, "workspaceId" | "wsRole">, grantId: string): Promise<AgentItem | null> {
  if (!/^[0-9a-f-]{36}$/.test(grantId)) return null;
  const all = await listAgents(viewerId, [ws]);
  return all.find((a) => a.grantIds.includes(grantId)) ?? null;
}

// Signs the agent out of this MCP URL: every grant of this person's agent
// on it, and their tokens. Its next call is refused (lib/mcp-auth.ts checks
// revokedAt).
export async function disconnectAgent(item: AgentItem, byUserId: string) {
  const now = new Date();
  for (const g of item.grantIds) await recordAgentEvent(g, "disconnected", { byUserId }).catch(() => {});
  await db.update(oauthGrant).set({ revokedAt: now }).where(and(inArray(oauthGrant.id, item.grantIds), isNull(oauthGrant.revokedAt)));
  await db.update(oauthToken).set({ revokedAt: now }).where(and(inArray(oauthToken.grantId, item.grantIds), isNull(oauthToken.revokedAt)));
}

// The MCP URLs this person may connect an agent with, in the given
// workspaces: every live URL for admins, the ones they were given for
// everyone else (lib/workspace.ts mayUseConnection), public ones for all.
export type ConnectOption = { id: string; url: string; name: string; shortId: string; prefix: string; workspace: string; isPublic: boolean };

export async function connectOptions(viewerId: string, workspaces: Pick<UserWorkspace, "workspaceId" | "wsRole" | "workspaceName">[]): Promise<ConnectOption[]> {
  if (workspaces.length === 0) return [];
  const ids = workspaces.map((w) => w.workspaceId);
  const rows = await db
    .select({ c: connection, orgSlug: organization.slug })
    .from(connection)
    .innerJoin(organization, eq(organization.id, connection.organizationId))
    .where(and(inArray(connection.workspaceId, ids), isNull(connection.deletedAt)))
    .orderBy(connection.createdAt);
  const mine = new Set(
    (await db.select({ id: connectionMember.connectionId }).from(connectionMember).where(eq(connectionMember.userId, viewerId))).map((r) => r.id),
  );
  const now = Date.now();
  return rows
    .filter(({ c }) => !(c.sunsetAt && c.sunsetAt.getTime() <= now))
    .filter(({ c }) => {
      const w = workspaces.find((x) => x.workspaceId === c.workspaceId);
      return w?.wsRole === "admin" || c.authMode === "public" || mine.has(c.id);
    })
    .map(({ c, orgSlug }) => {
      const url = connectionUrl(orgSlug, c.name, c.shortId);
      return {
        id: c.id,
        url,
        name: c.name,
        shortId: c.shortId,
        prefix: url.slice(0, url.length - `${c.name}/${c.shortId}`.length),
        workspace: workspaces.find((x) => x.workspaceId === c.workspaceId)?.workspaceName ?? "",
        isPublic: c.authMode === "public",
      };
    });
}

// Which agents the viewer has already connected through each MCP URL
// (its host or registered name), to tick those tiles on the connect page.
export async function myConnected(viewerId: string, connectionIds: string[]): Promise<Record<string, string[]>> {
  if (connectionIds.length === 0) return {};
  const rows = await db
    .select({ connId: oauthGrant.connectionId, clientId: oauthClient.clientId, clientName: oauthClient.clientName })
    .from(oauthGrant)
    .innerJoin(oauthClient, eq(oauthClient.id, oauthGrant.oauthClientId))
    .where(and(eq(oauthGrant.userId, viewerId), inArray(oauthGrant.connectionId, connectionIds), liveGrant));
  const out: Record<string, string[]> = {};
  for (const r of rows) if (r.connId) (out[r.connId] ??= []).push(agentHost(r.clientId, r.clientName));
  return out;
}

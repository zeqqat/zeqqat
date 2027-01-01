import { and, asc, desc, eq, gte, inArray, isNull, isNotNull, max, min, notLike, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../db";
import {
  agentRequest,
  apiEndpoint,
  callLog,
  connection,
  deletedWorkspace,
  instance,
  integration,
  oauthClient,
  organization,
  user,
  workspace,
} from "../db/schema";
import { chatLabel } from "./chat-session";
import { callState, lookupText, policyShortName, type CallState } from "./activity-format";
import { connectionUrl } from "./connections";
import { deletedWorkspaces } from "./deleted-workspaces";
import { agentHost } from "./permissions";
import { appCallsOnly } from "./overview";
import { builtinAction, builtinToolName } from "./tool-names";
import { listUserWorkspaces, type UserWorkspace } from "./workspace";

// The Activity screens (project doc activity-request-card-v1): requests
// on the list, a request's calls on its page, one call on the call page.
// Everything is read per viewer: only calls in workspaces the viewer can
// open in the current organization (org owners: all of them, and for 90 days
// the ones that were deleted, lib/deleted-workspaces.ts).

const NO_ID = "00000000-0000-0000-0000-000000000000";

export type Viewer = { userId: string; ws: UserWorkspace };

export async function visibleWorkspaceIds(v: Viewer): Promise<string[]> {
  const all = await listUserWorkspaces(v.userId);
  const ids = all.filter((w) => w.organizationId === v.ws.organizationId).map((w) => w.workspaceId);
  if (v.ws.orgRole === "owner") ids.push(...(await deletedWorkspaces(v.ws.organizationId)).map((w) => w.id));
  return ids.length ? ids : [NO_ID];
}

// The ones picked in Activity's filter, never more than the viewer may see.
export async function onlyVisible(v: Viewer, picked: string[]): Promise<string[]> {
  const ids = (await visibleWorkspaceIds(v)).filter((id) => picked.includes(id));
  return ids.length ? ids : [NO_ID];
}

const personalOrg = alias(organization, "personal_org");
const integrationOrg = alias(organization, "integration_org");
const connectionOrg = alias(organization, "connection_org");
// The app an instance belongs to. A call proxied to an app's own MCP server
// may have no endpoint row, so its app comes from the instance instead.
const instIntegration = alias(integration, "inst_integration");

const CALL_COLUMNS = {
  id: callLog.id,
  requestId: callLog.requestId,
  createdAt: callLog.createdAt,
  outcome: callLog.outcome,
  httpStatus: callLog.httpStatus,
  durationMs: callLog.durationMs,
  toolName: callLog.toolName,
  reason: callLog.reason,
  requestArgs: callLog.requestArgs,
  responseBody: callLog.responseBody,
  outboundRequest: callLog.outboundRequest,
  errorMessage: callLog.errorMessage,
  callerRole: callLog.callerRole,
  policyName: callLog.policyName,
  policyVersion: callLog.policyVersion,
  specRelease: callLog.specRelease,
  loggedAlias: callLog.instanceAlias,
  userId: callLog.userId,
  userName: user.name,
  userImage: user.image,
  username: personalOrg.slug,
  clientId: oauthClient.clientId,
  clientName: oauthClient.clientName,
  workspaceName: workspace.name,
  deletedName: deletedWorkspace.name,
  deletedUrls: deletedWorkspace.urls,
  instanceId: callLog.instanceId,
  instanceAlias: instance.alias,
  instanceBaseUrl: instance.baseUrl,
  op: apiEndpoint.name,
  summary: apiEndpoint.summary,
  kind: apiEndpoint.kind,
  method: apiEndpoint.method,
  path: apiEndpoint.path,
  integrationSlug: integration.slug,
  integrationName: integration.name,
  integrationLogo: integration.logoUrl,
  integrationOrgSlug: integrationOrg.slug,
  instIntegrationSlug: instIntegration.slug,
  instIntegrationName: instIntegration.name,
  instIntegrationLogo: instIntegration.logoUrl,
  connectionId: callLog.connectionId,
  connectionName: connection.name,
  connectionShortId: connection.shortId,
  connectionOrgSlug: connectionOrg.slug,
  accountSlug: organization.slug,
  accountKind: organization.kind,
};

function callsQuery() {
  return db
    .select(CALL_COLUMNS)
    .from(callLog)
    .innerJoin(organization, eq(organization.id, callLog.organizationId))
    .leftJoin(workspace, eq(workspace.id, callLog.workspaceId))
    .leftJoin(deletedWorkspace, eq(deletedWorkspace.id, callLog.workspaceId))
    .leftJoin(user, eq(user.id, callLog.userId))
    .leftJoin(personalOrg, and(eq(personalOrg.ownerUserId, callLog.userId), eq(personalOrg.kind, "personal")))
    .leftJoin(oauthClient, eq(oauthClient.id, callLog.oauthClientId))
    .leftJoin(instance, eq(instance.id, callLog.instanceId))
    .leftJoin(instIntegration, eq(instIntegration.id, instance.integrationId))
    .leftJoin(apiEndpoint, eq(apiEndpoint.id, callLog.apiEndpointId))
    .leftJoin(integration, eq(integration.id, apiEndpoint.integrationId))
    .leftJoin(integrationOrg, eq(integrationOrg.id, integration.organizationId))
    .leftJoin(connection, eq(connection.id, callLog.connectionId))
    .leftJoin(connectionOrg, eq(connectionOrg.id, connection.organizationId));
}

type CallRow = Awaited<ReturnType<ReturnType<typeof callsQuery>["execute"]>>[number];

export type Person = { name: string; username: string | null; image: string | null } | null;
export type Agent = { host: string };

export type ActivityCall = {
  id: string;
  requestId: string | null;
  at: string; // ISO
  state: CallState;
  httpStatus: number | null;
  durationMs: number;
  // Built-in calls show as quiet lines; `lookup` is their text and
  // `lookupTool` the Zeqqat tool that was called (zeqqat_search...).
  lookup: string | null;
  lookupTool: string | null;
  toolName: string; // canonical for integration calls
  op: string | null;
  summary: string | null;
  kind: string | null;
  method: string | null;
  path: string | null;
  integrationRef: string | null; // @author/slug
  integrationSlug: string | null;
  // The app's name and logo, for its mark (components/Marks.tsx).
  integrationName: string | null;
  integrationLogo: string | null;
  instanceId: string | null;
  instanceAlias: string | null;
  instanceBaseUrl: string | null;
  connectionId: string | null;
  connectionName: string | null;
  connectionShortId: string | null;
  connectionUrl: string | null;
  workspaceName: string;
  // Its workspace was deleted, and its MCP URL with it: nothing to link to.
  workspaceDeleted: boolean;
  account: { username: string; type: string };
  inputs: unknown;
  response: unknown;
  outbound: unknown;
  errorMessage: string | null;
  redactions: number;
  policyName: string | null;
  policyVersion: number | null;
  callerRole: string | null;
  specRelease: string | null;
  reason: string | null;
  person: Person;
  agent: Agent;
};

const REDACTED_MARK = "[redacted by zeqqat]";

function toCall(r: CallRow): ActivityCall {
  const action = builtinAction(r.toolName);
  const responseText = r.responseBody == null ? "" : JSON.stringify(r.responseBody);
  const deletedUrl = r.deletedUrls?.find((u) => u.id === r.connectionId);
  return {
    id: r.id,
    requestId: r.requestId,
    at: r.createdAt.toISOString(),
    state: callState(r.outcome),
    httpStatus: r.httpStatus,
    durationMs: r.durationMs,
    lookup: action ? lookupText(action, r.requestArgs) : null,
    lookupTool: action ? builtinToolName(action) : null,
    toolName: r.toolName,
    op: r.op,
    summary: r.summary ?? r.path,
    kind: r.kind,
    method: r.method,
    path: r.path,
    integrationRef: r.integrationOrgSlug && r.integrationSlug ? `@${r.integrationOrgSlug}/${r.integrationSlug}` : null,
    integrationSlug: r.integrationSlug ?? r.instIntegrationSlug,
    integrationName: r.integrationName ?? r.instIntegrationName,
    integrationLogo: r.integrationLogo ?? r.instIntegrationLogo,
    instanceId: r.instanceId,
    instanceAlias: r.loggedAlias ?? r.instanceAlias,
    instanceBaseUrl: r.instanceBaseUrl,
    connectionId: r.connectionId,
    connectionName: r.connectionName ?? deletedUrl?.name ?? null,
    connectionShortId: r.connectionShortId ?? deletedUrl?.shortId ?? null,
    connectionUrl:
      r.connectionOrgSlug && r.connectionName && r.connectionShortId ? connectionUrl(r.connectionOrgSlug, r.connectionName, r.connectionShortId) : null,
    workspaceName: r.workspaceName ?? (r.deletedName ? `${r.deletedName} (deleted)` : "Deleted workspace"),
    workspaceDeleted: r.workspaceName === null,
    account: { username: r.accountSlug, type: r.accountKind === "personal" ? "personal" : "organization" },
    inputs: r.requestArgs,
    response: r.responseBody,
    outbound: r.outboundRequest,
    errorMessage: r.errorMessage,
    redactions: responseText.split(REDACTED_MARK).length - 1,
    policyName: r.policyName,
    policyVersion: r.policyVersion,
    callerRole: r.callerRole,
    specRelease: r.specRelease,
    reason: r.reason,
    person: r.userId ? { name: r.userName ?? "Someone", username: r.username, image: r.userImage } : null,
    agent: { host: r.clientId ? agentHost(r.clientId, r.clientName ?? "") : (r.clientName ?? "public connection") },
  };
}

// ---------- Request cards ----------

export type RequestCard = {
  id: string; // request id, or "call-<id>" for a call logged before requests existed
  href: string;
  reason: string;
  legacy: boolean;
  person: Person;
  agent: Agent;
  // The LLM the agent said it runs on (lib/requests.ts), when it said.
  model: string | null;
  // The name the agent gave itself, for an agent inside another app (lib/harness.ts).
  app?: string | null;
  startedAt: string;
  lastAt: string;
  // Integration calls only; lookups don't count.
  states: CallState[];
  lookups: number;
  note: { tone: "blocked" | "error"; text: string } | null;
  // Null too when its MCP URL went with a deleted workspace: nothing to review.
  blocked: { op: string; instanceAlias: string | null; connectionId: string | null } | null;
  // Each with how many of the request's integration calls went through it.
  // `gone`: its workspace was deleted, so it has no page any more.
  connections: { id: string; name: string; shortId: string | null; calls: number; gone: boolean }[];
  integrations: { ref: string }[];
  instances: { id: string; alias: string; calls: number; appSlug: string; appName: string; appLogo: string | null }[];
  // The chat it came from (lib/chat-session.ts), when the agent sends one,
  // and how many requests came from that chat. Shown only when it's more
  // than this one.
  chat: { id: string; label: string; requests: number } | null;
};

function countBy(calls: ActivityCall[], key: (c: ActivityCall) => string | null): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of calls) {
    const k = key(c);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

function uniqBy<T>(items: T[], key: (t: T) => string | null): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const i of items) {
    const k = key(i);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(i);
  }
  return out;
}

function noteFor(calls: ActivityCall[]): RequestCard["note"] {
  const blocked = calls.find((c) => c.state === "blocked");
  if (blocked) {
    const policy = policyShortName(blocked.policyName);
    const op = blocked.op ?? blocked.toolName;
    return {
      tone: "blocked",
      text: policy ? `Stopped: ${op} is not on the ${policy} policy.` : (blocked.errorMessage ?? `Stopped: ${op} was not allowed.`),
    };
  }
  const failed = calls.find((c) => c.state === "error");
  if (failed) {
    const where = failed.instanceAlias ?? "The instance";
    return {
      tone: "error",
      text: failed.httpStatus ? `${where} answered ${failed.httpStatus}.` : (failed.errorMessage ?? `${failed.op ?? failed.toolName} failed.`),
    };
  }
  return null;
}

export function buildCard(id: string, reason: string, calls: ActivityCall[], legacy = false): RequestCard {
  const work = calls.filter((c) => !c.lookup);
  const first = calls[0];
  const blocked = work.find((c) => c.state === "blocked");
  const perConnection = countBy(work, (c) => c.connectionId);
  const perInstance = countBy(work, (c) => c.instanceId);
  return {
    id,
    // Inside the workspace (/<username>/<workspace> goes in front).
    href: legacy ? `/activity/call/${calls[0].id}` : `/activity/${id}`,
    reason,
    legacy,
    person: first.person,
    agent: first.agent,
    model: null,
    startedAt: first.at,
    lastAt: calls[calls.length - 1].at,
    states: work.map((c) => c.state),
    lookups: calls.length - work.length,
    note: noteFor(work),
    blocked: blocked && !blocked.workspaceDeleted ? { op: blocked.op ?? blocked.toolName, instanceAlias: blocked.instanceAlias, connectionId: blocked.connectionId } : null,
    connections: uniqBy(
      calls
        .filter((c) => c.connectionId && c.connectionName)
        .map((c) => ({
          id: c.connectionId!,
          name: c.connectionName!,
          shortId: c.connectionShortId,
          calls: perConnection.get(c.connectionId!) ?? 0,
          gone: c.workspaceDeleted,
        })),
      (c) => c.id,
    ),
    integrations: uniqBy(work.filter((c) => c.integrationRef).map((c) => ({ ref: c.integrationRef! })), (c) => c.ref),
    instances: uniqBy(
      work
        .filter((c) => c.instanceId && c.instanceAlias)
        .map((c) => ({
          id: c.instanceId!,
          alias: c.instanceAlias!,
          calls: perInstance.get(c.instanceId!) ?? 0,
          appSlug: c.integrationSlug ?? "",
          appName: c.integrationName ?? c.instanceAlias!,
          appLogo: c.integrationLogo,
        })),
      (c) => c.id,
    ),
    chat: null,
  };
}

// How many requests each chat holds, among the chats given.
async function chatSizes(chatIds: string[]): Promise<Map<string, number>> {
  if (chatIds.length === 0) return new Map();
  const rows = await db
    .select({ chatId: agentRequest.chatId, n: sql<number>`count(*)::int` })
    .from(agentRequest)
    .where(inArray(agentRequest.chatId, chatIds))
    .groupBy(agentRequest.chatId);
  return new Map(rows.map((r) => [r.chatId!, Number(r.n)]));
}

function withChat(card: RequestCard, chatId: string | null | undefined, sizes: Map<string, number>): RequestCard {
  return chatId ? { ...card, chat: { id: chatId, label: chatLabel(chatId), requests: sizes.get(chatId) ?? 1 } } : card;
}

export type RequestFilter = {
  limit?: number;
  personUsername?: string;
  // Overview tiles: only requests with a call since this time, a blocked
  // call, or a response the scrubber redacted. They count the current
  // workspace, so these filters narrow to it too.
  since?: Date;
  show?: "blocked" | "redacted" | null;
  // Activity's filters, each "any of these". A request shows when one of
  // its calls matches every group that has picks.
  people?: string[]; // usernames
  userId?: string;
  agentClientIds?: string[]; // oauth_client ids
  connectionIds?: string[];
  statuses?: ("blocked" | "error" | "hidden")[];
  // calls: requests with at least one call to an app; lookups: requests
  // made only of Zeqqat's own tools (search, describe...).
  type?: "calls" | "lookups" | null;
  // Only the requests from one chat (lib/chat-session.ts).
  chat?: string | null;
  // Only requests that reached this instance, connected still or not.
  instanceId?: string;
  // Only these workspaces, of the ones the viewer may see.
  workspaceIds?: string[];
};

export async function userIdsOf(usernames: string[]): Promise<string[]> {
  const ps = await db
    .select({ id: organization.ownerUserId })
    .from(organization)
    .where(and(inArray(organization.slug, usernames), eq(organization.kind, "personal")));
  return ps.map((p) => p.id).filter((x): x is string => !!x);
}

export async function listRequests(v: Viewer, opts: RequestFilter = {}): Promise<RequestCard[]> {
  const limit = opts.limit ?? 50;
  const narrowed = Boolean(opts.since || opts.show);
  const wsIds = opts.workspaceIds?.length ? await onlyVisible(v, opts.workspaceIds) : narrowed ? [v.ws.workspaceId] : await visibleWorkspaceIds(v);
  const inView = inArray(callLog.workspaceId, wsIds);
  const redacted = sql`position(${REDACTED_MARK} in ${callLog.responseBody}::text) > 0`;
  const statusConds = (opts.statuses ?? []).map((st) => (st === "hidden" ? redacted : eq(callLog.outcome, st)));
  // Narrowed by a tile: match the tile's count, which leaves out Zeqqat's
  // own tools, so a request made only of lookups doesn't show up here.
  const callFilter = and(
    narrowed || opts.type === "calls" || statusConds.length ? appCallsOnly : undefined,
    opts.since ? gte(callLog.createdAt, opts.since) : undefined,
    opts.show === "blocked" ? eq(callLog.outcome, "blocked") : undefined,
    opts.show === "redacted" ? redacted : undefined,
    statusConds.length ? or(...statusConds) : undefined,
    opts.agentClientIds?.length ? inArray(callLog.oauthClientId, opts.agentClientIds) : undefined,
    opts.connectionIds?.length ? inArray(callLog.connectionId, opts.connectionIds) : undefined,
    opts.instanceId ? eq(callLog.instanceId, opts.instanceId) : undefined,
    opts.chat
      ? inArray(callLog.requestId, db.select({ id: agentRequest.id }).from(agentRequest).where(eq(agentRequest.chatId, opts.chat)))
      : undefined,
  );

  let personFilter: SQL | undefined = opts.userId ? eq(callLog.userId, opts.userId) : undefined;
  const usernames = [...(opts.personUsername ? [opts.personUsername] : []), ...(opts.people ?? [])];
  if (usernames.length) {
    const ids = await userIdsOf(usernames);
    personFilter = and(personFilter, inArray(callLog.userId, ids.length ? ids : [NO_ID]));
  }
  const onlyLookups = opts.type === "lookups";
  const lookupsOnly = sql`bool_and(${callLog.toolName} like 'zeqqat\\_%' or ${callLog.toolName} like 'zeqqat-%')`;

  const [grouped, legacy] = await Promise.all([
    db
      .select({ requestId: callLog.requestId, last: max(callLog.createdAt), first: min(callLog.createdAt) })
      .from(callLog)
      .where(and(inView, isNotNull(callLog.requestId), personFilter, callFilter))
      .groupBy(callLog.requestId)
      .having(onlyLookups ? lookupsOnly : undefined)
      .orderBy(desc(max(callLog.createdAt)))
      .limit(limit),
    // Calls from before reasons were required: each is its own card. They
    // never hold lookups.
    onlyLookups
      ? Promise.resolve([] as { id: string; at: Date }[])
      : db
      .select({ id: callLog.id, at: callLog.createdAt })
      .from(callLog)
      .where(
        and(
          inView,
          isNull(callLog.requestId),
          personFilter,
          callFilter,
          notLike(callLog.toolName, "zeqqat\\_%"),
          notLike(callLog.toolName, "zeqqat-%"),
        ),
      )
      .orderBy(desc(callLog.createdAt))
      .limit(limit),
  ]);

  const requestIds = grouped.map((g) => g.requestId!).filter(Boolean);
  const [reqRows, groupedCalls, legacyCalls] = await Promise.all([
    requestIds.length
      ? db
          .select({ id: agentRequest.id, reason: agentRequest.reason, chatId: agentRequest.chatId, model: agentRequest.model, clientApp: agentRequest.clientApp })
          .from(agentRequest)
          .where(inArray(agentRequest.id, requestIds))
      : Promise.resolve([]),
    requestIds.length
      ? callsQuery().where(and(inView, inArray(callLog.requestId, requestIds))).orderBy(asc(callLog.createdAt))
      : Promise.resolve([]),
    legacy.length ? callsQuery().where(inArray(callLog.id, legacy.map((l) => l.id))) : Promise.resolve([]),
  ]);

  const reasons = new Map(reqRows.map((r) => [r.id, r.reason]));
  const chats = new Map(reqRows.map((r) => [r.id, r.chatId]));
  const models = new Map(reqRows.map((r) => [r.id, r.model]));
  const apps = new Map(reqRows.map((r) => [r.id, r.clientApp]));
  const sizes = await chatSizes([...new Set(reqRows.map((r) => r.chatId).filter((c): c is string => !!c))]);
  const byRequest = new Map<string, ActivityCall[]>();
  for (const r of groupedCalls) {
    const c = toCall(r);
    const list = byRequest.get(c.requestId!) ?? [];
    list.push(c);
    byRequest.set(c.requestId!, list);
  }

  const cards: RequestCard[] = [];
  for (const g of grouped) {
    const calls = byRequest.get(g.requestId!);
    if (calls?.length) cards.push(withChat({ ...buildCard(g.requestId!, reasons.get(g.requestId!) ?? "", calls), model: models.get(g.requestId!) ?? null, app: apps.get(g.requestId!) ?? null }, chats.get(g.requestId!), sizes));
  }
  for (const r of legacyCalls) {
    const c = toCall(r);
    cards.push(buildCard(`call-${c.id}`, c.summary ?? c.toolName, [c], true));
  }
  cards.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  return cards.slice(0, limit);
}

// ---------- One request ----------

export async function getRequest(v: Viewer, requestId: string): Promise<{ card: RequestCard; calls: ActivityCall[] } | null> {
  if (!/^[0-9a-f-]{36}$/.test(requestId)) return null;
  const wsIds = await visibleWorkspaceIds(v);
  const [req] = await db.select().from(agentRequest).where(eq(agentRequest.id, requestId)).limit(1);
  if (!req) return null;
  const rows = await callsQuery()
    .where(and(eq(callLog.requestId, requestId), inArray(callLog.workspaceId, wsIds)))
    .orderBy(asc(callLog.createdAt));
  if (rows.length === 0) return null;
  const calls = rows.map(toCall);
  const sizes = await chatSizes(req.chatId ? [req.chatId] : []);
  return { card: withChat({ ...buildCard(requestId, req.reason, calls), model: req.model, app: req.clientApp }, req.chatId, sizes), calls };
}

// ---------- One call ----------

export async function getCall(
  v: Viewer,
  callId: string,
): Promise<{ call: ActivityCall; request: { id: string; reason: string } | null; index: number; total: number; prev: ActivityCall | null; next: ActivityCall | null } | null> {
  if (!/^[0-9a-f-]{36}$/.test(callId)) return null;
  const wsIds = await visibleWorkspaceIds(v);
  const [row] = await callsQuery()
    .where(and(eq(callLog.id, callId), inArray(callLog.workspaceId, wsIds)))
    .limit(1);
  if (!row) return null;
  const call = toCall(row);
  if (!call.requestId) return { call, request: null, index: 0, total: 1, prev: null, next: null };

  const [req] = await db.select({ id: agentRequest.id, reason: agentRequest.reason }).from(agentRequest).where(eq(agentRequest.id, call.requestId));
  // Prev/next step through the request's integration calls, skipping lookups.
  const siblings = (
    await callsQuery()
      .where(and(eq(callLog.requestId, call.requestId), inArray(callLog.workspaceId, wsIds)))
      .orderBy(asc(callLog.createdAt))
  )
    .map(toCall)
    .filter((c) => !c.lookup);
  const index = siblings.findIndex((c) => c.id === call.id);
  return {
    call,
    request: req ?? null,
    index: Math.max(index, 0),
    total: siblings.length || 1,
    prev: index > 0 ? siblings[index - 1] : null,
    next: index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null,
  };
}

// ---------- Filter choices ----------

// What Activity's filter can pick from: the agents, people and MCP URLs
// that appear in the calls the viewer can see. Agents are grouped by the
// name the dashboard shows (several sign-ins of "Claude" are one choice).
export type ActivityFacets = {
  agents: { name: string; host: string; clientIds: string[] }[];
  people: { username: string; name: string; image: string | null; id: string }[];
  urls: { id: string; name: string; shortId: string }[];
  // Deleted in the last 90 days, for the account's owners.
  deleted: { id: string; name: string }[];
};

export async function activityFacets(v: Viewer, agentNameOf: (host: string) => string): Promise<ActivityFacets> {
  const wsIds = await visibleWorkspaceIds(v);
  const inView = inArray(callLog.workspaceId, wsIds);
  const [clients, people, urls, deleted] = await Promise.all([
    db
      .selectDistinct({ id: oauthClient.id, clientId: oauthClient.clientId, clientName: oauthClient.clientName })
      .from(callLog)
      .innerJoin(oauthClient, eq(oauthClient.id, callLog.oauthClientId))
      .where(inView),
    db
      .selectDistinct({ id: user.id, name: user.name, image: user.image, username: personalOrg.slug })
      .from(callLog)
      .innerJoin(user, eq(user.id, callLog.userId))
      .innerJoin(personalOrg, and(eq(personalOrg.ownerUserId, user.id), eq(personalOrg.kind, "personal")))
      .where(inView),
    db
      .selectDistinct({ id: connection.id, name: connection.name, shortId: connection.shortId })
      .from(callLog)
      .innerJoin(connection, eq(connection.id, callLog.connectionId))
      .where(inView),
    v.ws.orgRole === "owner" ? deletedWorkspaces(v.ws.organizationId) : [],
  ]);
  const agents = new Map<string, ActivityFacets["agents"][number]>();
  for (const c of clients) {
    const host = agentHost(c.clientId, c.clientName);
    const name = agentNameOf(host);
    const a = agents.get(name) ?? { name, host, clientIds: [] };
    a.clientIds.push(c.id);
    agents.set(name, a);
  }
  return {
    agents: [...agents.values()].sort((a, b) => a.name.localeCompare(b.name)),
    people: people.sort((a, b) => a.name.localeCompare(b.name)),
    urls: urls.sort((a, b) => a.name.localeCompare(b.name) || a.shortId.localeCompare(b.shortId)),
    deleted: deleted.map(({ id, name }) => ({ id, name })),
  };
}

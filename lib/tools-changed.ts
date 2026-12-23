import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { connection, oauthClient, oauthGrant, organization, toolsSeen, workspace } from "../db/schema";
import { AGENT_CLIENT_PREFIX, liveGrant } from "./agent-live";
import { agentBrand } from "./mcp-urls";
import { agentHost } from "./permissions";
import { APP_VERSION } from "./version";

// Telling agents when the tool list changes. Agents keep the list they
// fetched (Claude keeps it until you reconnect), so after an update that
// renames tools, or a policy change that adds or removes a run tool, they
// would go on with the old one. Zeqqat declares `tools.listChanged` and,
// because it has no standing connection to push on (every request is a
// POST, GET is 405), it says so in the answer to the agent's next call:
// that answer becomes an event stream whose first message is
// `notifications/tools/list_changed`, then the result as usual (MCP
// Streamable HTTP lets a server send notifications before the response).
// Each change is announced once per MCP URL + person + agent.
//
// Next to the hash, Zeqqat keeps the version and a hash per part of each
// tool, for the list the agent fetched and the one it would get now, so the
// dashboard (the agent's Tools tab) and the agent itself can be told what
// changed, and whether it matters (only descriptions vs tools gone).

type Tool = Record<string, unknown>;
export type ToolParts = Record<string, Record<string, string>>;

// Icons are left out: a new or reordered icon is not a new tool list, and
// agents shouldn't be told to reconnect for it.
function bare(t: unknown) {
  if (!t || typeof t !== "object") return t;
  const { icons: _icons, ...rest } = t as Tool;
  return rest;
}
const h = (v: unknown) => createHash("sha256").update(JSON.stringify(v ?? null)).digest("base64url").slice(0, 12);

export function toolsFingerprint(tools: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(tools.map(bare))).digest("base64url").slice(0, 22);
}

// An input schema without its descriptions: what a call must send. A new
// wording of a parameter's description changes no call, so it counts with
// the tool's description, not its inputs.
function withoutDescriptions(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withoutDescriptions);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== "description").map(([k, x]) => [k, withoutDescriptions(x)]));
}

function descriptionsOf(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => descriptionsOf(x, out));
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (k === "description" && typeof x === "string") out.push(x);
      else descriptionsOf(x, out);
    }
  }
  return out;
}

// One hash per part a person or agent would care about.
export function toolParts(tools: unknown[]): ToolParts {
  const out: ToolParts = {};
  for (const t of tools.map(bare) as Tool[]) {
    if (!t || typeof t.name !== "string") continue;
    out[t.name] = {
      description: h([t.description, descriptionsOf(t.inputSchema)]),
      inputs: h(withoutDescriptions(t.inputSchema)),
      outputs: h(t.outputSchema),
      title: h([t.title, t.annotations]),
    };
  }
  return out;
}

export type ToolsDiff = { added: string[]; removed: string[]; changed: { name: string; parts: string[] }[] };

export function diffTools(seen: ToolParts | null | undefined, current: ToolParts | null | undefined): ToolsDiff | null {
  if (!seen || !current) return null;
  const added = Object.keys(current).filter((n) => !(n in seen));
  const removed = Object.keys(seen).filter((n) => !(n in current));
  const changed = Object.keys(current)
    .filter((n) => n in seen)
    .map((n) => ({ name: n, parts: Object.keys(current[n]).filter((p) => current[n][p] !== seen[n][p]) }))
    .filter((c) => c.parts.length > 0);
  return { added, removed, changed };
}

// Nothing the agent relies on is gone or works differently: only words
// (descriptions, titles) or result shapes changed. Calls send the same
// inputs either way, and results always come in the current shape, so
// reconnecting can wait. (Output schemas must only change additively: a
// client holding the old one validates new results against it.)
export function onlyWording(d: ToolsDiff | null): boolean {
  return !!d && d.added.length === 0 && d.removed.length === 0 && d.changed.length > 0 && d.changed.every((c) => c.parts.every((p) => p === "description" || p === "title" || p === "outputs"));
}

// New tools an agent with an old list can already call through the run tools
// it has (lib/mcp-tools.ts toolLoopsViaRun). When these are all that is new,
// nobody has to reconnect.
const REACHABLE_ANYWAY = ["zeqqat_loop"];

export function onlyReachableAdded(d: ToolsDiff | null): boolean {
  return !!d && d.added.length > 0 && d.added.every((n) => REACHABLE_ANYWAY.includes(n)) && d.removed.length === 0 && (d.changed.length === 0 || onlyWording({ ...d, added: [] }));
}

// Remember the list this agent just fetched. Returns whether it differs
// from the one it had before (for the agent's history).
export async function rememberToolsSeen(key: string, fingerprint: string, parts: ToolParts, version: string): Promise<boolean> {
  const [row] = await db.select({ fingerprint: toolsSeen.fingerprint }).from(toolsSeen).where(eq(toolsSeen.key, key));
  const set = { fingerprint, notified: null, current: fingerprint, seenVersion: version, seenTools: parts, currentVersion: version, currentTools: parts };
  await db
    .insert(toolsSeen)
    .values({ key, ...set })
    .onConflictDoUpdate({ target: toolsSeen.key, set: { ...set, updatedAt: sql`now()` } });
  return !row || row.fingerprint !== fingerprint;
}

// On every call: the list Zeqqat would give this agent now, so the
// dashboard can tell an agent that kept an old list.
export async function noteCurrentTools(key: string, current: string, parts: ToolParts, version: string): Promise<void> {
  await db
    .insert(toolsSeen)
    .values({ key, fingerprint: "", current, currentVersion: version, currentTools: parts })
    .onConflictDoUpdate({ target: toolsSeen.key, set: { current, currentVersion: version, currentTools: parts, updatedAt: sql`now()` } });
}

// An AI that signed its person up from a prompt (lib/agent-signup.ts) calls
// Zeqqat with curl before its own app has ever fetched the list. It has no
// old list, so its first call counts as having today's, or a brand-new
// person would be told to reconnect.
export async function startOnCurrentTools(key: string, oauthClientId: string | null, current: string, parts: ToolParts, version: string): Promise<void> {
  if (!oauthClientId) return;
  const [row] = await db.select({ key: toolsSeen.key }).from(toolsSeen).where(eq(toolsSeen.key, key));
  if (row) return;
  const [client] = await db.select({ clientId: oauthClient.clientId }).from(oauthClient).where(eq(oauthClient.id, oauthClientId));
  if (!client?.clientId.startsWith(AGENT_CLIENT_PREFIX)) return;
  await db
    .insert(toolsSeen)
    .values({ key, fingerprint: current, seenVersion: version, seenTools: parts, current, currentVersion: version, currentTools: parts })
    .onConflictDoNothing();
}

// The key for a signed-in caller: MCP URL, person, agent (oauth_client id).
export function seenKeyFor(connectionId: string, userId: string, oauthClientId: string | null): string {
  return `${connectionId}:${userId}:${oauthClientId ?? ""}`;
}

// Agents still working from an old tool list. Only connected agents count
// (lib/agent-live.ts): a disconnected or expired one can't fix it and
// shouldn't be listed. One entry per MCP URL + person + agent (by host), so
// an agent that registered again when it reconnected (ChatGPT) and left its
// old registration behind counts once, by the registration it used last.
export type StaleAgent = {
  connectionId: string;
  userId: string;
  host: string;
  clientIds: string[]; // every oauth_client of this agent here
  grantId: string; // the one it used last
  seenVersion: string | null;
  currentVersion: string | null;
  diff: ToolsDiff | null;
};

export async function staleAgents(filter: { connectionId?: string; userId?: string }): Promise<StaleAgent[]> {
  const grants = await db
    .select({
      grantId: oauthGrant.id,
      connectionId: oauthGrant.connectionId,
      userId: oauthGrant.userId,
      oauthClientId: oauthGrant.oauthClientId,
      clientId: oauthClient.clientId,
      clientName: oauthClient.clientName,
      lastSeenAt: oauthGrant.lastSeenAt,
      createdAt: oauthGrant.createdAt,
    })
    .from(oauthGrant)
    .innerJoin(oauthClient, eq(oauthClient.id, oauthGrant.oauthClientId))
    .where(
      and(
        liveGrant,
        filter.connectionId ? eq(oauthGrant.connectionId, filter.connectionId) : undefined,
        filter.userId ? eq(oauthGrant.userId, filter.userId) : undefined,
      ),
    );
  if (grants.length === 0) return [];
  const keys = grants.filter((g) => g.connectionId).map((g) => seenKeyFor(g.connectionId!, g.userId, g.oauthClientId));
  const seen = await db.select().from(toolsSeen).where(inArray(toolsSeen.key, keys));

  type G = (typeof grants)[number] & { host: string; row?: (typeof seen)[number] };
  const groups = new Map<string, G[]>();
  for (const g of grants) {
    if (!g.connectionId) continue;
    const host = agentHost(g.clientId, g.clientName);
    const row = seen.find((s) => s.key === seenKeyFor(g.connectionId!, g.userId, g.oauthClientId));
    const k = `${g.connectionId}:${g.userId}:${host}`;
    groups.set(k, [...(groups.get(k) ?? []), { ...g, host, row }]);
  }
  const at = (g: G) => Math.max(g.lastSeenAt?.getTime() ?? 0, g.row?.updatedAt.getTime() ?? 0, g.createdAt.getTime());
  const out: StaleAgent[] = [];
  for (const list of groups.values()) {
    const last = [...list].sort((a, b) => at(b) - at(a))[0];
    const r = last.row;
    if (!r || !r.current || r.current === r.fingerprint) continue;
    out.push({
      connectionId: last.connectionId!,
      userId: last.userId,
      host: last.host,
      clientIds: [...new Set(list.map((g) => g.oauthClientId))],
      grantId: last.grantId,
      seenVersion: r.fingerprint ? r.seenVersion : null,
      currentVersion: r.currentVersion,
      diff: diffTools(r.seenTools, r.currentTools),
    });
  }
  return out;
}

// The tool list an agent has against the one it would get now, for its
// Tools tab. Null when Zeqqat hasn't seen it fetch or call yet.
export async function toolListState(connectionId: string, userId: string, oauthClientIds: string[]) {
  const rows = await db
    .select()
    .from(toolsSeen)
    .where(inArray(toolsSeen.key, oauthClientIds.map((c) => seenKeyFor(connectionId, userId, c))));
  const r = rows.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  if (!r) return null;
  const behind = !!r.current && r.current !== r.fingerprint;
  return {
    behind,
    seenVersion: r.fingerprint ? r.seenVersion : null,
    // Rows from before versions were kept: what it would get now is this
    // version's list.
    currentVersion: r.currentVersion ?? APP_VERSION,
    diff: behind ? diffTools(r.seenTools, r.currentTools) : { added: [], removed: [], changed: [] },
    current: Object.keys(r.currentTools ?? r.seenTools ?? {}),
  };
}

// Whether to announce a change on this call. True once per new list the
// agent hasn't fetched yet; an agent Zeqqat has never seen fetch a list
// (it fetched one before this existed) is told once too, which is harmless:
// it just fetches the list again.
export async function shouldAnnounce(key: string, fingerprint: string): Promise<boolean> {
  const [row] = await db.select().from(toolsSeen).where(eq(toolsSeen.key, key));
  if (row && (row.fingerprint === fingerprint || row.notified === fingerprint)) return false;
  await db
    .insert(toolsSeen)
    .values({ key, fingerprint: row?.fingerprint ?? "", notified: fingerprint })
    .onConflictDoUpdate({ target: toolsSeen.key, set: { notified: fingerprint, updatedAt: sql`now()` } });
  return true;
}

export const LIST_CHANGED = { jsonrpc: "2.0", method: "notifications/tools/list_changed" } as const;

// The answer as an event stream: the notification first, then the result.
export function withListChanged(result: unknown, status: number): Response {
  const event = (m: unknown) => `event: message\ndata: ${JSON.stringify(m)}\n\n`;
  return new Response(event(LIST_CHANGED) + event(result), {
    status,
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}

export function acceptsEventStream(request: Request): boolean {
  return (request.headers.get("accept") ?? "").toLowerCase().includes("text/event-stream");
}

// What this agent is told on a call when its list is old: the versions,
// what changed, whether it really needs to reconnect now, and the page that
// shows the same changes to the user. Null when it is up to date.
export async function behindNotice(key: string, current: { fingerprint: string; parts: ToolParts; version: string }, agent: string, changesUrl: string | null): Promise<string | null> {
  const [row] = await db.select().from(toolsSeen).where(eq(toolsSeen.key, key));
  if (row && row.fingerprint === current.fingerprint) return null;
  const had = row?.fingerprint ? row.seenVersion : null;
  const d = diffTools(row?.fingerprint ? row.seenTools : null, current.parts);
  const versions = had ? `you have the list from Zeqqat v${had}, Zeqqat is now on v${current.version}` : `Zeqqat changed since ${agent} fetched it (now v${current.version})`;
  const parts: string[] = [];
  if (d) {
    if (d.added.length) parts.push(`new tools: ${d.added.join(", ")}`);
    if (d.removed.length) parts.push(`removed: ${d.removed.join(", ")}`);
    if (d.changed.length) parts.push(`changed: ${d.changed.map((c) => `${c.name} (${c.parts.join(", ")})`).join("; ")}`);
  }
  const what = parts.length ? ` What changed: ${parts.join(". ")}.` : "";
  const advice = onlyWording(d)
    ? ` Only descriptions, titles or result shapes changed, so every tool you have still works: reconnecting can wait, mention it to the user only if it comes up.`
    : onlyReachableAdded(d)
      ? ` Nobody has to reconnect: every tool you have still works, and you can use ${d!.added.join(", ")} now. Call zeqqat_read with name "zeqqat_loop", any instance name and inputs { "action": "list" } or { "action": "guide" }, and zeqqat_create the same way for the other actions.`
      : ` Tell the user to reconnect Zeqqat in ${agent} to get the new tools; until then some tools may be missing or work differently.`;
  const link = changesUrl ? ` The user can see the changes at ${changesUrl}.` : "";
  return `Your Zeqqat tool list is out of date: ${versions}.${what}${advice}${link}`;
}

// One person's agents on an old list, everywhere they're connected, for the
// banner only they see (components/StaleToolsBanner.tsx). Reconnecting is
// per MCP URL, so each entry names the agent and the MCP URL, and links to
// that agent's Tools tab, which shows what changed.
export type StaleEntry = {
  agent: string;
  mcpUrl: string;
  account: string;
  workspace: string;
  changes: string; // the agent's Tools tab
  from: string | null; // the version of the list it has
  to: string | null; // the version it would get
  wordingOnly: boolean;
};

export async function staleForUser(userId: string): Promise<StaleEntry[]> {
  const mine = await staleAgents({ userId });
  if (mine.length === 0) return [];
  const conns = await db
    .select({ id: connection.id, name: connection.name, shortId: connection.shortId, account: organization.slug, workspace: workspace.slug })
    .from(connection)
    .innerJoin(organization, eq(organization.id, connection.organizationId))
    .innerJoin(workspace, eq(workspace.id, connection.workspaceId))
    .where(and(inArray(connection.id, [...new Set(mine.map((m) => m.connectionId))]), isNull(connection.deletedAt)));
  const out: StaleEntry[] = [];
  for (const m of mine) {
    const c = conns.find((x) => x.id === m.connectionId);
    if (!c) continue;
    out.push({
      agent: agentBrand(m.host, m.host).label,
      mcpUrl: `${c.name}/${c.shortId}`,
      account: c.account,
      workspace: c.workspace,
      changes: `/${c.account}/${c.workspace}/agents/${m.grantId}?tab=tools`,
      from: m.seenVersion,
      to: m.currentVersion ?? APP_VERSION,
      wordingOnly: onlyWording(m.diff),
    });
  }
  return out;
}

// The agent's name for the notice it gets ("Claude"), from its OAuth client.
export async function agentLabel(oauthClientId: string | null): Promise<string> {
  if (!oauthClientId) return "your agent";
  const [c] = await db.select({ clientId: oauthClient.clientId, name: oauthClient.clientName }).from(oauthClient).where(eq(oauthClient.id, oauthClientId));
  return c ? agentBrand(c.clientId, c.name).label : "your agent";
}

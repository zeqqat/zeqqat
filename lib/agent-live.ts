import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "../db";
import { agentEvent, oauthGrant, oauthToken } from "../db/schema";
import { cleanName } from "./chat-session";
import { newId } from "./id";

// The oauth_client id of an AI that signed its person up from a prompt
// (lib/agent-signup.ts) starts with this.
export const AGENT_CLIENT_PREFIX = "zq_agent_";

// Whether an agent is still connected. Agents never say goodbye: removing
// Zeqqat inside ChatGPT or Claude just drops their tokens, and neither MCP
// nor OAuth has a message for it. So a grant counts as connected only while
// it can still get in: not disconnected in Zeqqat, and holding a refresh
// token that hasn't expired (30 days, renewed every time the agent
// refreshes). Once that token runs out the agent has to sign in again, so
// it is gone for sure. "Last seen" (below) is only an estimate on top.
// An agent that signed its person up from a prompt (lib/agent-signup.ts)
// holds an 'agent' token and an 'assertion' instead of a refresh token.
export const liveGrant = sql`(${oauthGrant.revokedAt} is null and exists (
  select 1 from ${oauthToken}
  where ${oauthToken.grantId} = ${oauthGrant.id}
    and ${oauthToken.kind} <> 'access'
    and ${oauthToken.revokedAt} is null
    and ${oauthToken.expiresAt} > now()
))`;

// When a grant's sign-in stops working (the newest expiry of what keeps it signed in),
// or null if it has none.
export async function signInEnds(grantIds: string[]): Promise<Date | null> {
  if (grantIds.length === 0) return null;
  const [row] = await db
    .select({ at: sql<Date | null>`max(${oauthToken.expiresAt})` })
    .from(oauthToken)
    .where(and(inArray(oauthToken.grantId, grantIds), ne(oauthToken.kind, "access"), isNull(oauthToken.revokedAt)));
  return row?.at ? new Date(row.at) : null;
}

// Any sign of life: a request on the MCP URL or a token refresh. Written at
// most every five minutes per agent.
export async function touchGrant(grantId: string): Promise<void> {
  await db
    .update(oauthGrant)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(oauthGrant.id, grantId), sql`(${oauthGrant.lastSeenAt} is null or ${oauthGrant.lastSeenAt} < now() - interval '5 minutes')`));
}

// What the agent says about itself: its app name and version, and the MCP
// version it asked for. Only the agent's own claim. In `initialize` it is in
// the params; from MCP 2026-07-28 on it comes in every request's `_meta`.
export type ClientSays = { app: string | null; version: string | null; protocol: string | null };

export function clientSays(params: unknown): ClientSays {
  const p = (params ?? {}) as Record<string, unknown>;
  const meta = (p._meta ?? {}) as Record<string, unknown>;
  const info = (p.clientInfo ?? meta["io.modelcontextprotocol/clientInfo"] ?? {}) as { name?: unknown; version?: unknown };
  return { app: cleanName(info.name), version: cleanName(info.version), protocol: cleanName(p.protocolVersion ?? meta["io.modelcontextprotocol/protocolVersion"]) };
}

// Keeps the latest answer, and each name once: an app that runs several
// agents signs in once, and every agent in it says its own (lib/harness.ts).
const MAX_APPS = 20;

export async function noteClientInfo(grantId: string, { app, version, protocol }: ClientSays): Promise<void> {
  if (!app && !version && !protocol) return;
  const had = sql`coalesce(${oauthGrant.apps}, '{}'::jsonb)`;
  const entry = JSON.stringify({ version, protocol, at: new Date().toISOString() });
  await db
    .update(oauthGrant)
    .set({
      clientApp: app,
      clientAppVersion: version,
      protocolVersion: protocol,
      ...(app
        ? {
            apps: sql`case when jsonb_exists(${had}, ${app}::text) or (select count(*) from jsonb_object_keys(${had})) < ${MAX_APPS}
              then ${had} || jsonb_build_object(${app}::text, ${entry}::jsonb) else ${oauthGrant.apps} end`,
          }
        : {}),
    })
    .where(eq(oauthGrant.id, grantId));
}

export type AgentEventKind = "connected" | "reconnected" | "tools" | "disconnected";

export async function recordAgentEvent(grantId: string, kind: AgentEventKind, opts: { byUserId?: string | null; detail?: unknown } = {}): Promise<void> {
  await db.insert(agentEvent).values({ id: newId(), grantId, kind, byUserId: opts.byUserId ?? null, detail: (opts.detail ?? null) as never });
}

export async function agentEvents(grantIds: string[], limit = 100) {
  if (grantIds.length === 0) return [];
  return db.select().from(agentEvent).where(inArray(agentEvent.grantId, grantIds)).orderBy(desc(agentEvent.at)).limit(limit);
}

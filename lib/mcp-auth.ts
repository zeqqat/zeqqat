import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../db";
import { oauthGrant, oauthToken, organization, workspace } from "../db/schema";
import type { CallerRole } from "./connections";
import { touchGrant } from "./agent-live";
import { sha256Hex } from "./oauth-crypto";
import { mayUseConnection, workspaceRoleFor } from "./workspace";

export type AccountType = "personal" | "organization";

// organization.kind is 'personal' | 'organization'; anything else is a bug,
// and reading it as an organization is the safer guess (it never claims a
// single owner who isn't one).
export function accountType(kind: string): AccountType {
  return kind === "personal" ? "personal" : "organization";
}

export type McpContext = {
  organizationId: string;
  workspaceId: string;
  organizationSlug: string;
  // The owning account's type, shown to the model as context.currentAccount.type.
  organizationKind: AccountType;
  workspaceName: string;
  oauthClientId: string | null;
  userId: string | null;
  // The OAuth grant behind the token (null on public MCP URLs).
  grantId?: string | null;
  // The connection URL the call came in on (/<org>/mcp/<name>/<id>). Every
  // call has one: the bare /mcp endpoint is retired.
  connectionId: string;
  // The connection's name, shown to the model in the context. Set by the
  // route from the URL's connection row.
  connectionName?: string | null;
  // Its short id, so the model can tell same-named MCP URLs apart.
  connectionShortId?: string | null;
  callerRole: CallerRole;
  // Set during a sunset's warning period: the replacement URL and cutoff,
  // carried in the server's instructions and on every result.
  notice?: string | null;
  // Per tools/call, set by lib/mcp-server.ts: the agent's reason and the
  // request it groups into (lib/requests.ts). Every log row carries both.
  reason?: string | null;
  requestId?: string | null;
  // The chat the call came from (lib/chat-session.ts), when the agent sends one.
  chatId?: string | null;
  // The name the agent gave itself (lib/harness.ts), when it is known.
  clientApp?: string | null;
  // The loop lap the agent is running (lib/loops/runtime.ts), so its calls
  // and Zeqqat's workflow calls are tied to the lap in Activity.
  loopLapId?: string | null;
};

// Tokens that work as a bearer: the hourly 'access' token, and the 'agent'
// token of an AI that signed its person up from a prompt.
export const BEARER_KINDS = ["access", "agent"];
export const AGENT_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// An 'agent' token sits in the AI's own settings, where nothing refreshes
// it, so using it keeps it alive: 30 days from the last use, like a refresh
// token that is renewed on every refresh. Written at most once a day.
async function keepAgentToken(row: { id: string; kind: string; expiresAt: Date }) {
  if (row.kind !== "agent") return;
  const next = Date.now() + AGENT_TOKEN_TTL_MS;
  if (next - row.expiresAt.getTime() < 24 * 60 * 60 * 1000) return;
  await db
    .update(oauthToken)
    .set({ expiresAt: new Date(next) })
    .where(and(eq(oauthToken.id, row.id), isNull(oauthToken.revokedAt)));
}

// `expect` is the connection the URL named. A token is only valid on the
// URL it was issued for: a token from a "deployment" connection can't be
// replayed against a "social" one (naming doc v2, section 9).
export async function resolveBearerToken(
  request: Request,
  expect: { connectionId: string; workspaceId: string },
): Promise<McpContext | null> {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const raw = auth.slice("Bearer ".length).trim();
  if (!raw) return null;

  const tokenHash = sha256Hex(raw);
  const tokenRow = await db.query.oauthToken.findFirst({
    where: and(eq(oauthToken.tokenHash, tokenHash), inArray(oauthToken.kind, BEARER_KINDS), isNull(oauthToken.revokedAt)),
  });
  if (!tokenRow || tokenRow.expiresAt.getTime() < Date.now()) return null;

  const grant = await db.query.oauthGrant.findFirst({ where: eq(oauthGrant.id, tokenRow.grantId) });
  if (!grant || grant.revokedAt) return null;

  const wanted = expect.connectionId;
  if (!grant.connectionId || grant.connectionId !== wanted || grant.workspaceId !== expect.workspaceId) return null;

  const [org, ws] = await Promise.all([
    db.query.organization.findFirst({ where: eq(organization.id, grant.organizationId) }),
    db.query.workspace.findFirst({ where: eq(workspace.id, grant.workspaceId) }),
  ]);
  if (!org || !ws) return null;

  // On a connection URL the caller's current workspace role is looked up on
  // every request, so removing someone from the workspace (or demoting
  // them) takes effect immediately, not at token expiry.
  if (!grant.userId) return null;
  const callerRole: CallerRole | null = await workspaceRoleFor(grant.userId, grant.workspaceId);
  if (!callerRole) return null;
  // Taken off the MCP URL's people list: the token stops working too.
  if (!(await mayUseConnection(grant.userId, wanted, grant.workspaceId))) return null;
  await touchGrant(grant.id).catch(() => {});
  await keepAgentToken(tokenRow).catch(() => {});

  return {
    organizationId: grant.organizationId,
    workspaceId: grant.workspaceId,
    organizationSlug: org.slug,
    organizationKind: accountType(org.kind),
    workspaceName: ws.name,
    oauthClientId: grant.oauthClientId,
    userId: grant.userId,
    grantId: grant.id,
    connectionId: wanted,
    callerRole,
  };
}

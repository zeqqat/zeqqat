import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../db";
import { oauthGrant, oauthToken, workspace } from "../db/schema";
import { getConnectionById, listConnections, primaryConnection, sunsetState, type ConnectionRow } from "./connections";
import { publicUrl } from "./env";
import { newId } from "./id";
import { BEARER_KINDS, resolveBearerToken, type McpContext } from "./mcp-auth";
import { sha256Hex } from "./oauth-crypto";
import { finishSetup, personalAccountOf } from "./setup";
import { listUserWorkspaces, mayUseConnection } from "./workspace";

// The one address everyone pastes into their agent: zeqqat.com/mcp. It is
// a front door, not a connection of its own. Signing in through it picks
// one of the person's MCP URLs (skipped when there is only one, made on
// the spot when there is none), and the token it gets is that MCP URL's
// token: the same grant, the same policy, the same activity. Per-URL
// addresses keep working; this only saves a new user from having to find
// one before their agent can connect.

export const FIXED_MCP_PATH = "/mcp";

export function fixedMcpUrl(): string {
  return `${publicUrl()}${FIXED_MCP_PATH}`;
}

// RFC 9728 for the fixed address.
export function fixedResourceMetadata() {
  return {
    resource: fixedMcpUrl(),
    resource_name: "Zeqqat",
    resource_logo_uri: `${publicUrl()}/zeqqat-square-512.png`,
    authorization_servers: [publicUrl()],
    scopes_supported: ["mcp"],
    bearer_methods_supported: ["header"],
  };
}

// RFC 8707: is this `resource` the fixed address?
export function isFixedResource(resource: string | undefined | null): boolean {
  if (!resource) return false;
  try {
    const u = new URL(resource);
    return u.origin === new URL(publicUrl()).origin && u.pathname.replace(/\/+$/, "") === FIXED_MCP_PATH;
  } catch {
    return false;
  }
}

// Every MCP URL this person may sign an agent in to: members-only, live,
// in a workspace they can open, and given to them (admins have them all).
export async function usableConnections(userId: string): Promise<(ConnectionRow & { workspaceName: string })[]> {
  const out: (ConnectionRow & { workspaceName: string })[] = [];
  for (const ws of await listUserWorkspaces(userId)) {
    for (const c of await listConnections(ws.workspaceId)) {
      if (c.authMode !== "members" || c.deletedAt || sunsetState(c) === "cutoff") continue;
      if (!(await mayUseConnection(userId, c.id, ws.workspaceId))) continue;
      out.push({ ...c, workspaceName: ws.workspaceName });
    }
  }
  return out;
}

// A new user who connects their AI before anything else has no workspace
// yet. They asked for an MCP URL, so this makes their first workspace
// ("default", in their personal account) and its MCP URL. Their Dokploy
// joins it later from the workspace's Apps page, and so
// reaches the agent already connected.
export async function makeFirstMcpUrl(userId: string): Promise<ConnectionRow | null> {
  const own = await personalAccountOf(userId);
  if (!own) return null;
  const existing = (await usableConnections(userId))[0];
  if (existing) return existing;
  const mine = (await listUserWorkspaces(userId)).find((w) => w.organizationId === own.id);
  let ws = mine;
  if (!ws) {
    await db.insert(workspace).values({ id: newId(), organizationId: own.id, slug: "default", name: "default", setupCompletedAt: new Date() });
    // The account's setup flow would make a second workspace for the
    // first Dokploy; this one is the workspace now.
    await finishSetup(own.id);
    ws = (await listUserWorkspaces(userId)).find((w) => w.organizationId === own.id);
  }
  if (!ws) return null;
  return primaryConnection(ws, userId);
}

// A token sent to the fixed address: whichever MCP URL its grant is for,
// checked exactly as that URL checks it.
export async function resolveFixedToken(request: Request): Promise<{ ctx: McpContext; conn: ConnectionRow } | null> {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const raw = auth.slice("Bearer ".length).trim();
  if (!raw) return null;
  const tokenRow = await db.query.oauthToken.findFirst({
    where: and(eq(oauthToken.tokenHash, sha256Hex(raw)), inArray(oauthToken.kind, BEARER_KINDS), isNull(oauthToken.revokedAt)),
  });
  if (!tokenRow) return null;
  const grant = await db.query.oauthGrant.findFirst({ where: eq(oauthGrant.id, tokenRow.grantId) });
  if (!grant?.connectionId) return null;
  const conn = await getConnectionById(grant.connectionId);
  if (!conn || conn.deletedAt) return null;
  const ctx = await resolveBearerToken(request, { connectionId: conn.id, workspaceId: conn.workspaceId });
  if (!ctx) return null;
  return { ctx, conn };
}

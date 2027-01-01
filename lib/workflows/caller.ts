import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import { connection, oauthGrant, organization, workspace } from "../../db/schema";
import type { workflowRun } from "../../db/schema";
import { sunsetState } from "../connections";
import { accountType, type McpContext } from "../mcp-auth";
import { mayUseConnection, workspaceRoleFor } from "../workspace";

// A run goes on without its agent there, so the access it started with is
// looked up again before every call, the same way a token is checked on
// every request (lib/mcp-auth.ts): the MCP URL still exists, the agent is
// still signed in, and the person still has a role. What the role and the
// policy allow is then the executor's check, as for any other call.
export async function callerOfRun(run: Pick<typeof workflowRun.$inferSelect, "connectionId" | "workspaceId" | "userId" | "grantId" | "oauthClientId" | "reason" | "requestId"> & { lapId: string | null }): Promise<{ ctx: McpContext } | { gone: string }> {
  const [row] = await db
    .select({ c: connection, w: workspace, o: organization })
    .from(connection)
    .innerJoin(workspace, eq(workspace.id, connection.workspaceId))
    .innerJoin(organization, eq(organization.id, connection.organizationId))
    .where(and(eq(connection.id, run.connectionId), isNull(connection.deletedAt)));
  if (!row || row.w.id !== run.workspaceId) return { gone: "The MCP URL this run started on was deleted." };
  if (sunsetState(row.c) === "cutoff") return { gone: "The MCP URL this run started on was retired." };
  if (run.grantId) {
    const [g] = await db.select({ revokedAt: oauthGrant.revokedAt }).from(oauthGrant).where(eq(oauthGrant.id, run.grantId));
    if (!g || g.revokedAt) return { gone: "The agent that started this run was disconnected." };
  }
  const role = await workspaceRoleFor(run.userId, run.workspaceId);
  if (!role || !(await mayUseConnection(run.userId, run.connectionId, run.workspaceId))) return { gone: "The person who started this run no longer has access to this MCP URL." };
  return {
    ctx: {
      organizationId: row.o.id,
      workspaceId: row.w.id,
      organizationSlug: row.o.slug,
      organizationKind: accountType(row.o.kind),
      workspaceName: row.w.name,
      oauthClientId: run.oauthClientId,
      userId: run.userId,
      grantId: run.grantId,
      connectionId: row.c.id,
      connectionName: row.c.name,
      connectionShortId: row.c.shortId,
      callerRole: role,
      reason: run.reason,
      requestId: run.requestId,
      loopLapId: run.lapId,
    },
  };
}

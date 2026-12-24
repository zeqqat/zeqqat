import { eq } from "drizzle-orm";
import { ActivityFeed } from "../../../components/activity/ActivityFeed";
import { OverviewTiles } from "../../../components/OverviewTiles";
import { ConnectAi, FirstApp, MemberStart } from "../../../components/Onboarding";
import { db } from "../../../db";
import { instance } from "../../../db/schema";
import { listRequests, visibleWorkspaceIds } from "../../../lib/activity";
import { getConnection, primaryConnection } from "../../../lib/connections";
import { connectionMember, connection } from "../../../db/schema";
import { and, asc, isNull } from "drizzle-orm";
import { here, requireWorkspace } from "../../../lib/guard";
import { loopStats, recentLaps } from "../../../lib/loops/pages";
import { getTodayStats, listWorkspacePeople } from "../../../lib/overview";
import { listConnectedAgents } from "../../../lib/permissions";
import { hasOwnAgent } from "../../../lib/workspace";

import { inWorkspace } from "../../../lib/instance-scope";

// The overview (/<username>/<workspace>) walks a new user through setup, one screen per missing piece, then
// becomes the overview: anyone without an agent → connect their AI; an owner
// without any app → pick one; otherwise the overview.
export default async function OverviewPage({ params }: { params: Record<string, string | string[] | undefined> }) {
  const base = await here();
  const { user, ws } = await requireWorkspace();
  const isOwner = ws.role === "owner";

  const [instances, agents] = await Promise.all([
    db
      .select({ id: instance.id, alias: instance.alias, lastStatus: instance.lastStatus, lastVersion: instance.lastVersion })
      .from(instance)
      .where(inWorkspace(ws.workspaceId))
      .orderBy(instance.createdAt),
    listConnectedAgents(ws.workspaceId),
  ]);

  // Owners finish setup once the workspace has any agent; a member's own
  // first run is about connecting their own agent.
  const needsAgent = isOwner ? agents.length === 0 : !(await hasOwnAgent(ws.workspaceId, user.id));
  if (needsAgent) {
    if (isOwner) {
      // The URL to hand out is the workspace's primary connection.
      const conn = await primaryConnection(ws, user.id);
      return <ConnectAi mcpUrl={conn.url} urlId={conn.id} />;
    }
    // A member gets the MCP URL their invite named (connection_member).
    const [given] = await db
      .select({ id: connection.id })
      .from(connectionMember)
      .innerJoin(connection, eq(connection.id, connectionMember.connectionId))
      .where(and(eq(connectionMember.userId, user.id), eq(connection.workspaceId, ws.workspaceId), isNull(connection.deletedAt)))
      .orderBy(asc(connection.createdAt))
      .limit(1);
    const conn = (given && (await getConnection(ws.workspaceId, given.id))) || (await primaryConnection(ws, user.id));
    return <MemberStart mcpUrl={conn.url} organization={ws.organizationName} base={base} />;
  }

  // Connected, with nothing to reach yet: the next step is an app. The rest of
  // the workspace is open. The app belongs to the account and this workspace
  // uses it.
  if (ws.orgRole === "owner" && instances.length === 0) {
    const [any] = await db.select({ id: instance.id }).from(instance).where(eq(instance.organizationId, ws.organizationId)).limit(1);
    if (!any) {
      return (
        <FirstApp
          base={base}
          account={ws.organizationSlug}
          organizationId={ws.organizationId}
          workspace={{ id: ws.workspaceId, slug: ws.workspaceSlug }}
          params={params}
        />
      );
    }
  }

  const viewer = { userId: user.id, ws };
  const [stats, loops, recent, laps, people] = await Promise.all([
    getTodayStats([ws.workspaceId]),
    loopStats(ws.organizationId),
    listRequests(viewer, { limit: 5 }),
    visibleWorkspaceIds(viewer).then((ids) => recentLaps(ids, { limit: 5 })),
    listWorkspacePeople(ws.organizationId, ws.workspaceId),
  ]);
  const agentHosts = [...new Set(agents.map((a) => a.host))];

  return (
    <div>
      <OverviewTiles
        stats={stats}
        loops={loops.of(ws.workspaceId)}
        agentHosts={agentHosts}
        instances={instances}
        people={people}
        base={base}
      />

      <div className="zq-block">
        <div className="zq-block-h">
          <h2 className="zq-block-t">Recent activity</h2>
          <a href={`${base}/activity`} className="zq-block-a">
            See all
          </a>
        </div>
        {recent.length + laps.length === 0 ? <p className="zq-empty">No calls yet.</p> : <ActivityFeed requests={recent} laps={laps} limit={5} base={base} />}
      </div>
    </div>
  );
}

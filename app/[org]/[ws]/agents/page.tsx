import { AgentList } from "../../../../components/Agents";
import { listAgents } from "../../../../lib/agent-list";
import { here, requireWorkspace } from "../../../../lib/guard";
import { toCardItem } from "./card-item";

// The agents connected to this workspace: admins see everyone's, everyone
// else their own (lib/agent-list.ts).
export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ disconnected?: string }> }) {
  const base = await here();
  const { user, ws } = await requireWorkspace();
  const { disconnected } = await searchParams;
  const items = await listAgents(user.id, [ws]);
  const admin = ws.wsRole === "admin";
  return (
    <div>
      {disconnected && (
        <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>Disconnected. Its next call is refused.</span>
        </div>
      )}
      <AgentList
        items={items.map((i) => toCardItem(i, ws.organizationSlug))}
        connectHref={`${base}/agents/connect`}
        showPerson={admin}
        viewerId={user.id}
        empty={admin ? "No agents yet. Connect one with an MCP URL." : "You haven't connected an agent yet."}
      />
    </div>
  );
}

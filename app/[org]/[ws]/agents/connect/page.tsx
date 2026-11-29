import { CrumbLast } from "../../../../../components/AppShell";
import { ConnectAgents } from "../../../../../components/Agents";
import { connectOptions, myConnected } from "../../../../../lib/agent-list";
import { primaryConnection } from "../../../../../lib/connections";
import { requireWorkspace } from "../../../../../lib/guard";

// Connect an agent: pick the MCP URL (when there's more than one this
// person may use), then the agent. ?url=<id> preselects one.
export default async function ConnectAgentPage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const { user, ws } = await requireWorkspace();
  const { url } = await searchParams;
  let options = await connectOptions(user.id, [ws]);
  if (options.length === 0 && ws.wsRole === "admin") {
    await primaryConnection(ws, user.id);
    options = await connectOptions(user.id, [ws]);
  }
  const connected = await myConnected(user.id, options.map((o) => o.id));
  const initial = options.find((o) => o.id === url)?.id ?? options.find((o) => !o.isPublic)?.id ?? options[0]?.id ?? "";
  return (
    <div>
      <CrumbLast text="Connect" />
      {options.length === 0 ? (
        <p className="zq-empty">No MCP URL you can use yet. Ask a workspace admin to give you one.</p>
      ) : (
        <ConnectAgents options={options} connected={connected} initial={initial} showWorkspace={false} />
      )}
    </div>
  );
}

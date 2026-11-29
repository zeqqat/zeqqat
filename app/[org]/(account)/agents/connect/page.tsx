import { CrumbLast } from "../../../../../components/AppShell";
import { ConnectAgents } from "../../../../../components/Agents";
import { connectOptions, myConnected } from "../../../../../lib/agent-list";
import { requireAccount } from "../../../../../lib/guard";
import { listUserWorkspaces } from "../../../../../lib/workspace";

// Connect an agent from the account level: every MCP URL this person may
// use in the account's workspaces, each named with its workspace.
export default async function AccountConnectAgentPage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const { user, acct } = await requireAccount();
  const { url } = await searchParams;
  const mine = (await listUserWorkspaces(user.id)).filter((w) => w.organizationId === acct.organizationId);
  const options = await connectOptions(user.id, mine);
  const connected = await myConnected(user.id, options.map((o) => o.id));
  const initial = options.find((o) => o.id === url)?.id ?? options.find((o) => !o.isPublic)?.id ?? options[0]?.id ?? "";
  return (
    <div>
      <CrumbLast text="Connect" />
      {options.length === 0 ? (
        <p className="zq-empty">No MCP URL you can use yet. Ask a workspace admin to give you one.</p>
      ) : (
        <ConnectAgents options={options} connected={connected} initial={initial} showWorkspace={mine.length > 1} />
      )}
    </div>
  );
}

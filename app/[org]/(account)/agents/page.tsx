import { AgentList } from "../../../../components/Agents";
import { listAgents } from "../../../../lib/agent-list";
import { accountHref, requireAccount } from "../../../../lib/guard";
import { listUserWorkspaces } from "../../../../lib/workspace";
import { toCardItem } from "../../[ws]/agents/card-item";

// Every agent in this account's workspaces the viewer can open: everyone's
// in the workspaces they admin, their own elsewhere. Each card opens the
// agent's page in its workspace.
export default async function AccountAgentsPage() {
  const { user, acct } = await requireAccount();
  const mine = (await listUserWorkspaces(user.id)).filter((w) => w.organizationId === acct.organizationId);
  const items = await listAgents(user.id, mine);
  const adminAnywhere = mine.some((w) => w.wsRole === "admin");
  return (
    <AgentList
      items={items.map((i) => toCardItem(i, acct.organizationSlug))}
      connectHref={mine.length ? accountHref(acct, "/agents/connect") : null}
      showPerson={adminAnywhere}
      viewerId={user.id}
      showWorkspace={mine.length > 1}
      empty={mine.length ? "No agents yet. Connect one with an MCP URL." : "This account has no workspace yet. Make one first."}
    />
  );
}

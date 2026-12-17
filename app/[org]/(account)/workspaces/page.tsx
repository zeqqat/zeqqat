import { CountHead, NewWorkspaceButton, WorkspaceGrid } from "../../../../components/AccountPages";
import { workspaceCards } from "../../../../lib/accounts";
import { requireAccount } from "../../../../lib/guard";
import { listUserWorkspaces } from "../../../../lib/workspace";
import { newWorkspaceChoices } from "../../account-home";

// An account's workspaces (personal account or organization). A card opens
// that workspace; its owners add new ones. The account's Overview
// (/<username>) shows the same cards among the rest.
export default async function AccountWorkspacesPage() {
  const { user, acct: ws } = await requireAccount();
  const cards = await workspaceCards(ws.organizationId, await listUserWorkspaces(user.id));
  const choices = ws.orgRole === "owner" ? await newWorkspaceChoices(ws.organizationId) : null;
  return (
    <div>
      <CountHead n={cards.length} one="workspace" many="workspaces">
        {choices && <NewWorkspaceButton account={ws.organizationSlug} instances={choices.instances} existing={choices.existing} />}
      </CountHead>
      <WorkspaceGrid cards={cards} />
    </div>
  );
}

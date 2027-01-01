import { redirect } from "next/navigation";
import { CopyButton } from "../../../../components/CopyButton";
import { ManageRow } from "../../../../components/McpUrlPage";
import { WorkspaceSettingsHead, workspaceSettingsTabs } from "../../../../components/SettingsFrame";
import { deleteWorkspaceAction, renameWorkspaceAction, transferWorkspaceAction } from "../../../../lib/actions/workspace";
import { KEEP_DAYS } from "../../../../lib/deleted-workspaces";
import { publicUrl } from "../../../../lib/env";
import { hrefIn, requireWorkspace } from "../../../../lib/guard";
import { listUserAccounts } from "../../../../lib/workspace";

// A workspace's Settings: the card (name, @account/workspace, counts), then
// tabs (components/SettingsFrame.tsx; Members is the page next door). General
// holds the workspace name and address; Transfer only shows in a personal
// account; Delete only for owners when the account has another workspace
// (Gaita, 2026-11-21).

const ERRORS: Record<string, [string, string]> = {
  name: ["general", "Give the workspace a name."],
  confirm: ["delete", "That didn't match. Type it exactly as shown."],
  last: ["delete", "An account needs at least one workspace."],
  confirm_transfer: ["transfer", "That didn't match. Type it exactly as shown."],
  transfer: ["transfer", "That transfer didn't go through. Pick an organization you own."],
  transfer_personal: ["transfer", "Only workspaces under your own username can be transferred."],
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, ws } = await requireWorkspace();
  const params = await searchParams;
  const isAdmin = ws.wsRole === "admin";
  const isOwner = ws.orgRole === "owner";
  const personal = ws.organizationKind === "personal";
  const errKey = typeof params.error === "string" ? params.error : "";
  const error = ERRORS[errKey];

  const canTransfer = personal && isOwner;
  const teamOrgs = canTransfer
    ? (await listUserAccounts(user.id))
        .filter((a) => a.organizationKind === "organization" && a.orgRole === "owner")
        .map((a) => ({ id: a.organizationId, slug: a.organizationSlug, name: a.organizationName, kind: a.organizationKind, orgRole: a.orgRole }))
    : [];

  const tabs = await workspaceSettingsTabs(ws);
  const asked = typeof params.tab === "string" ? params.tab : error?.[0];
  const tab = tabs.some(([t]) => t === asked) ? asked! : "general";
  if (tab === "members") redirect(hrefIn(ws, "/members"));

  // The workspace just deleted: deleting one lands on the account's next one.
  const deletedId = typeof params.deleted === "string" && /^[0-9a-f-]{36}$/.test(params.deleted) ? params.deleted : null;
  const address = `${publicUrl()}/${ws.organizationSlug}/${ws.workspaceSlug}`;

  return (
    <div>
      {(params.saved || params.deleted || params.transferred) && (
        <div className="zq-ok-box zq-st-msg" role="status">
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>
            {params.deleted ? (
              <>
                Workspace deleted. You can still see what it did in{" "}
                <a href={`${hrefIn(ws)}/activity${deletedId ? `?workspace=${deletedId}` : ""}`}>Activity</a> for {KEEP_DAYS} days.
              </>
            ) : params.transferred ? (
              "Workspace transferred. Its MCP URLs have new addresses; the old ones keep working and tell agents the new one."
            ) : (
              "Saved."
            )}
          </span>
        </div>
      )}
      {error && (
        <div className="zq-warn-box zq-st-msg" role="alert">
          <span className="ic" aria-hidden="true">
            !
          </span>
          <span>{error[1]}</span>
        </div>
      )}

      <div className="zq-in-card">
        <WorkspaceSettingsHead user={user} ws={ws} tab={tab} />

        <div className="zq-mb-list">
          {tab === "general" && (
            <>
              {isAdmin ? (
                <ManageRow
                  title="Workspace name"
                  value={ws.workspaceName}
                  button="Edit"
                  submit="Save"
                  formId="st-name"
                  open={errKey === "name"}
                >
                  <form action={renameWorkspaceAction} id="st-name">
                    <input className="zq-input" name="name" defaultValue={ws.workspaceName} maxLength={60} aria-label="Workspace name" />
                  </form>
                </ManageRow>
              ) : (
                <div className="zq-mu-mrow">
                  <div className="zq-mu-mrow-h">
                    <span className="zq-mu-mrow-t">
                      <b>Workspace name</b>
                      <small>{ws.workspaceName}</small>
                    </span>
                  </div>
                </div>
              )}
              <div className="zq-mu-mrow">
                <div className="zq-mu-mrow-h">
                  <span className="zq-mu-mrow-t">
                    <b>Address</b>
                    <small className="zq-st-url">{address.replace(/^https?:\/\//, "")}</small>
                  </span>
                  <CopyButton text={address} />
                </div>
              </div>
            </>
          )}

          {tab === "transfer" && (
            <ManageRow
              title="Transfer to an organization"
              value="Moves its instances, MCP URLs and policies to an organization you own. Old MCP URLs keep working and point agents to the new ones."
              button="Transfer"
              submit="Transfer"
              formId="st-transfer"
              open={errKey.startsWith("confirm_transfer") || errKey === "transfer"}
            >
              {teamOrgs.length === 0 ? (
                <p className="zq-empty">Create an organization first (the arrow beside @{ws.organizationSlug} in the top bar), then transfer this workspace to it.</p>
              ) : (
                <form action={transferWorkspaceAction} id="st-transfer" className="zq-st-form">
                  <select className="zq-select" name="to_org" aria-label="Organization">
                    {teamOrgs.map((o) => (
                      <option key={o.id} value={o.id}>
                        @{o.slug}
                      </option>
                    ))}
                  </select>
                  <input className="zq-input" name="confirm" placeholder={`Type ${ws.workspaceSlug} to confirm`} aria-label={`Type ${ws.workspaceSlug} to confirm`} autoComplete="off" />
                </form>
              )}
            </ManageRow>
          )}

          {tab === "delete" && (
            <ManageRow
              title="Delete this workspace"
              value={`Its MCP URLs stop working at once. Your apps and loops stay in your account. You can still see what it did in Activity for ${KEEP_DAYS} days. After that, its activity is deleted for good.`}
              button="Delete"
              submit="Delete workspace"
              formId="st-delete"
              danger
              open={errKey === "confirm"}
            >
              <form action={deleteWorkspaceAction} id="st-delete">
                <input className="zq-input" name="confirm" placeholder={`Type ${ws.workspaceSlug} to confirm`} aria-label={`Type ${ws.workspaceSlug} to confirm`} autoComplete="off" />
              </form>
            </ManageRow>
          )}
        </div>
      </div>
    </div>
  );
}


import { edition } from "../lib/edition";
import { accountHref, hrefIn } from "../lib/guard";
import { accountScope } from "../lib/integration-scope";
import { workspaceCards } from "../lib/accounts";
import { accountPeople } from "../lib/members";
import { policyCards } from "../lib/policy-pages";
import { installsOf } from "../lib/selfhost-installs";
import { listUserWorkspaces, siblingCount, type UserAccount, type UserWorkspace } from "../lib/workspace";
import { AccountAvatar } from "./PathSwitch";
import { SettingsCounts, SettingsTabs } from "./SettingsHead";

// The head and tabs of Settings, for an account and for a workspace. Members
// is one of the tabs but keeps its own address (/members, with a page per
// person under it), so both pages draw this (Gaita, 2027-01-01).

type Me = { id: string; name: string; image?: string | null };

export async function accountSettingsTabs(acct: UserAccount): Promise<[string, string][]> {
  const isOwner = acct.orgRole === "owner";
  const tabs: [string, string][] = [
    ["general", "General"],
    ["members", "Members"],
  ];
  // zeqqat.com doesn't offer self-hosting here. Someone who did install one
  // from it still finds its claim link and its key.
  if (edition() === "cloud" && isOwner && (await installsOf(acct.organizationId)).length > 0) tabs.push(["self-host", "Self-host"]);
  if (acct.organizationKind !== "personal" && isOwner) tabs.push(["delete", "Delete"]);
  return tabs;
}

export async function AccountSettingsHead({ user, acct, tab }: { user: Me; acct: UserAccount; tab: string }) {
  const personal = acct.organizationKind === "personal";
  const isOwner = acct.orgRole === "owner";
  const mine = personal && isOwner;
  const userWs = await listUserWorkspaces(user.id);
  const { workspaceIds } = await accountScope(user.id, acct);
  const [cards, people, policies, tabs] = await Promise.all([
    workspaceCards(acct.organizationId, userWs),
    accountPeople(acct.organizationId, user.id),
    policyCards(acct.organizationId, workspaceIds, false),
    accountSettingsTabs(acct),
  ]);
  const sum = (k: "instances" | "urls") => cards.reduce((n, c) => n + c[k], 0);
  const name = mine ? user.name : acct.organizationName;
  const account = { slug: acct.organizationSlug, name, kind: acct.organizationKind as "personal" | "organization" };
  return (
    <>
      <div className="zq-mu-person zq-mb-row is-head zq-st-head">
        <span className="zq-st-av">
          <AccountAvatar account={account} image={mine ? user.image : null} size="lg" />
        </span>
        <div className="zq-mu-pt">
          <div className="zq-mu-pl">
            <span className="zq-mu-pn">
              <b>{name}</b> <span>@{acct.organizationSlug}</span>
            </span>
            <span className="zq-mb-role">{isOwner ? "Owner" : "Member"}</span>
          </div>
          <SettingsCounts
            counts={[
              { icon: "workspaces", n: cards.length, title: "Workspaces" },
              { icon: "people", n: people.length, title: "People" },
              { icon: "apps", n: sum("instances"), title: "Apps" },
              { icon: "url", n: sum("urls"), title: "MCP URLs" },
              { icon: "policy", n: policies.length, title: "Policies" },
            ]}
          />
        </div>
      </div>
      <SettingsTabs tabs={tabs} tab={tab} base={accountHref(acct)} />
    </>
  );
}

export async function workspaceSettingsTabs(ws: UserWorkspace): Promise<[string, string][]> {
  const isOwner = ws.orgRole === "owner";
  const tabs: [string, string][] = [
    ["general", "General"],
    ["members", "Members"],
  ];
  if (ws.organizationKind === "personal" && isOwner) tabs.push(["transfer", "Transfer"]);
  if (isOwner && (await siblingCount(ws.organizationId)) > 1) tabs.push(["delete", "Delete"]);
  return tabs;
}

export async function WorkspaceSettingsHead({ user, ws, tab }: { user: Me; ws: UserWorkspace; tab: string }) {
  const personal = ws.organizationKind === "personal";
  const isOwner = ws.orgRole === "owner";
  const mine = await listUserWorkspaces(user.id);
  const [cards, policies, tabs] = await Promise.all([
    workspaceCards(ws.organizationId, mine),
    policyCards(ws.organizationId, [ws.workspaceId], true),
    workspaceSettingsTabs(ws),
  ]);
  const card = cards.find((c) => c.id === ws.workspaceId);
  const role = isOwner ? "Owner" : ws.wsRole.charAt(0).toUpperCase() + ws.wsRole.slice(1);
  const account = { slug: ws.organizationSlug, name: ws.organizationName, kind: ws.organizationKind as "personal" | "organization" };
  return (
    <>
      <div className="zq-mu-person zq-mb-row is-head zq-st-head">
        <span className="zq-st-mark is-ws" aria-hidden="true">
          {(ws.workspaceName || "W").trim().charAt(0).toUpperCase()}
        </span>
        <div className="zq-mu-pt">
          <div className="zq-mu-pl">
            <span className="zq-mu-pn">
              <b>{ws.workspaceName}</b>
            </span>
            <span className="zq-mb-role">{role}</span>
          </div>
          <div className="zq-mu-pl">
            <span className="zq-st-addr">
              <AccountAvatar account={account} image={personal && isOwner ? user.image : null} size="sm" />
              <span>@{ws.organizationSlug}</span>
              <i>/</i>
              <span>{ws.workspaceSlug}</span>
            </span>
          </div>
          <SettingsCounts
            counts={[
              { icon: "apps", n: card?.instances ?? 0, title: "Apps" },
              { icon: "url", n: card?.urls ?? 0, title: "MCP URLs" },
              { icon: "people", n: card?.people ?? 0, title: "People" },
              { icon: "policy", n: policies.length, title: "Policies used" },
            ]}
          />
        </div>
      </div>
      <SettingsTabs tabs={tabs} tab={tab} base={hrefIn(ws)} />
    </>
  );
}

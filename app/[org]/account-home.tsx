import { eq } from "drizzle-orm";
import { OrgOverview } from "../../components/OrgOverview";
import { db } from "../../db";
import { instance, integration, workspace } from "../../db/schema";
import { workspaceCards } from "../../lib/accounts";
import { listRequests } from "../../lib/activity";
import { accountHref, hrefIn, requireAccount } from "../../lib/guard";
import { accountPeople } from "../../lib/members";
import { accountApps, accountTodayStats } from "../../lib/org-overview";
import { listUserWorkspaces } from "../../lib/workspace";

// What "+ New workspace" offers: the account's instances to start with,
// and the workspace names already taken.
export async function newWorkspaceChoices(organizationId: string) {
  const [insts, slugs] = await Promise.all([
    db
      .select({ id: instance.id, alias: instance.alias, baseUrl: instance.baseUrl, appSlug: integration.slug, appName: integration.name, appLogo: integration.logoUrl })
      .from(instance)
      .innerJoin(integration, eq(integration.id, instance.integrationId))
      .where(eq(instance.organizationId, organizationId)),
    db.select({ slug: workspace.slug }).from(workspace).where(eq(workspace.organizationId, organizationId)),
  ]);
  return {
    instances: insts.map(({ baseUrl, ...r }) => ({ ...r, host: baseUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, "") })),
    existing: slugs.map((x) => x.slug),
  };
}

// The account's Overview (/<username>, personal account or organization):
// what its people open first. Workspaces have their own page too
// (/<username>/workspaces).
export default async function AccountOverviewPage() {
  const { user, acct } = await requireAccount();
  const isOwner = acct.orgRole === "owner";
  const mine = (await listUserWorkspaces(user.id)).filter((w) => w.organizationId === acct.organizationId);
  const wsIds = mine.map((w) => w.workspaceId);
  const first = mine[0] ?? null;
  const [cards, stats, apps, people, recent, choices] = await Promise.all([
    workspaceCards(acct.organizationId, mine),
    accountTodayStats(wsIds),
    accountApps(acct.organizationId, wsIds, isOwner),
    accountPeople(acct.organizationId, user.id),
    first ? listRequests({ userId: user.id, ws: first }, { limit: 5 }) : Promise.resolve([]),
    isOwner ? newWorkspaceChoices(acct.organizationId) : Promise.resolve(null),
  ]);
  return (
    <OrgOverview
      name={acct.organizationName}
      slug={acct.organizationSlug}
      isOwner={isOwner}
      accountBase={accountHref(acct)}
      activityBase={first ? hrefIn(first) : null}
      stats={stats}
      apps={apps}
      cards={cards}
      people={people}
      recent={recent}
      newWorkspace={choices}
    />
  );
}

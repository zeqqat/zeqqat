import { eq } from "drizzle-orm";
import { OrgOverview } from "../../components/OrgOverview";
import { db } from "../../db";
import { instance, integration, workspace } from "../../db/schema";
import { accountLine, hostOf } from "../../lib/account-line";
import { workspaceCards } from "../../lib/accounts";
import { listRequests, visibleWorkspaceIds } from "../../lib/activity";
import { accountHref, hrefIn, requireAccount } from "../../lib/guard";
import { accountPeople } from "../../lib/members";
import { loopStats, recentLaps } from "../../lib/loops/pages";
import { accountApps } from "../../lib/org-overview";
import { getTodayStats } from "../../lib/overview";
import { listUserWorkspaces } from "../../lib/workspace";

// What "+ New workspace" offers: the account's instances to start with,
// and the workspace names already taken.
export async function newWorkspaceChoices(organizationId: string) {
  const [insts, slugs] = await Promise.all([
    db
      .select({ id: instance.id, alias: instance.alias, baseUrl: instance.baseUrl, accountName: instance.accountName, appSlug: integration.slug, appName: integration.name, appLogo: integration.logoUrl })
      .from(instance)
      .innerJoin(integration, eq(integration.id, instance.integrationId))
      .where(eq(instance.organizationId, organizationId)),
    db.select({ slug: workspace.slug }).from(workspace).where(eq(workspace.organizationId, organizationId)),
  ]);
  return {
    instances: insts.map(({ baseUrl, accountName, ...r }) => ({ ...r, host: accountLine(hostOf(baseUrl), accountName ? { name: accountName, image: null } : null) ?? hostOf(baseUrl) })),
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
  const viewer = first ? { userId: user.id, ws: first } : null;
  const [cards, stats, loops, apps, people, recent, laps, choices] = await Promise.all([
    workspaceCards(acct.organizationId, mine),
    getTodayStats(wsIds),
    loopStats(acct.organizationId),
    accountApps(acct.organizationId, wsIds, isOwner),
    accountPeople(acct.organizationId, user.id),
    viewer ? listRequests(viewer, { limit: 5 }) : [],
    viewer ? visibleWorkspaceIds(viewer).then((ids) => recentLaps(ids, { limit: 5 })) : [],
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
      loops={loops.all}
      recent={recent}
      laps={laps}
      newWorkspace={choices}
    />
  );
}

import { desc, eq, inArray } from "drizzle-orm";
import { CrumbLast } from "../../../../components/AppShell";
import { oldAddHref } from "../../../../components/AddApp";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AppsView } from "../../../../components/AppsView";
import { AppTabs, appTab, type AppTab } from "../../../../components/AppTabs";
import { db } from "../../../../db";
import { instance, integration, workspace, workspaceInstance } from "../../../../db/schema";
import { hereAccount, requireAccount } from "../../../../lib/guard";
import { parseTags } from "../../../../lib/app-find";
import { APPS_ALL_COOKIE } from "../../../../lib/app-groups";
import { cardsFor, countsByApp } from "../../../../lib/instance-cards";
import { integrationCards, integrationTools, KINDS, type Kind } from "../../../../lib/integrations";
import { reviewableOrgIds } from "../../../../lib/feedback";

// Calls and people belong to a workspace, so the account's app page has
// only these two tabs.
const ACCOUNT_TABS: AppTab[] = ["instances", "tools"];

// The account owns its Dokploy instances (connected once, used by any of
// its workspaces). Each card counts the workspaces that may use it; the
// instance's page decides which.
export default async function AccountInstancesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const acct = await hereAccount();
  const { user, acct: ws } = await requireAccount();
  const params = await searchParams;
  const isOwner = ws.orgRole === "owner";
  const old = oldAddHref(acct, params);
  if (old) redirect(old);
  const rows = await db
    .select({
      id: instance.id,
      alias: instance.alias,
      baseUrl: instance.baseUrl,
      credential: instance.credential,
      lastStatus: instance.lastStatus,
      keyDeletedAt: instance.keyDeletedAt,
      lastVersion: instance.lastVersion,
      lastValidatedAt: instance.lastValidatedAt,
      specVersion: instance.specVersion,
      specCheckedAt: instance.specCheckedAt,
      integrationId: integration.id,
      appSlug: integration.slug,
      appName: integration.name,
      appLogo: integration.logoUrl,
    })
    .from(instance)
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .where(eq(instance.organizationId, ws.organizationId))
    .orderBy(desc(instance.createdAt));
  const ids = rows.map((r) => r.id);
  const given = ids.length
    ? await db
        .select({ instanceId: workspaceInstance.instanceId, name: workspace.name })
        .from(workspaceInstance)
        .innerJoin(workspace, eq(workspace.id, workspaceInstance.workspaceId))
        .where(inArray(workspaceInstance.instanceId, ids))
    : [];
  const workspacesOf = new Map<string, string[]>();
  for (const g of given) workspacesOf.set(g.instanceId, [...(workspacesOf.get(g.instanceId) ?? []), g.name]);
  const cards = await cardsFor(rows, null, workspacesOf);
  const app = typeof params.app === "string" ? params.app : null;
  const [totals, jar] = await Promise.all([countsByApp(cards), cookies()]);

  const mine = app ? rows.filter((r) => r.appSlug === app) : [];
  const tab = appTab(params.tab, ACCOUNT_TABS);
  let detail: React.ReactNode = undefined;
  if (mine.length > 0) {
    const integrationId = mine[0].integrationId;
    const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
    let tools = null;
    if (tab === "tools") {
      const kinds = one("kinds")
        .split(",")
        .filter((k): k is Kind => (KINDS as readonly string[]).includes(k));
      const [found, [card], reviewable] = await Promise.all([
        integrationTools(integrationId, one("q").trim().slice(0, 80), kinds),
        integrationCards([integrationId]),
        reviewableOrgIds(user.id),
      ]);
      if (card) tools = { ...found, counts: card.kinds, publisher: reviewable.includes(card.orgId), publisherSlug: card.orgSlug };
    }
    detail = (
      <AppTabs
        slug={app!}
        tab={tab}
        tabs={ACCOUNT_TABS}
        cards={cards.filter((c) => c.appSlug === app)}
        linkBase={acct}
        addHref={isOwner ? `${acct}/apps/add?app=${encodeURIComponent(app!)}` : null}
        tools={tools}
        activity={null}
        now={0}
      />
    );
  }

  return (
    <div>
      {params.connected && (
        <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>
            Connected <b>{String(params.connected)}</b>. Its key is saved and encrypted.
          </span>
        </div>
      )}
      {params.app_removed && (
        <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>
            Removed <b>{String(params.app_removed)}</b> and its tools from Zeqqat.
          </span>
        </div>
      )}
      {params.disconnected && (
        <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>
            Disconnected <b>{String(params.disconnected)}</b>. Its key is deleted from Zeqqat, and everything it was used for stays in Activity.
          </span>
        </div>
      )}
      {app && <CrumbLast text={cards.find((c) => c.appSlug === app)?.appName ?? app} />}
      <AppsView
        cards={cards}
        totals={totals}
        app={app}
        initialAll={jar.get(APPS_ALL_COOKIE)?.value === "1"}
        addSlot={
          isOwner ? (
            <a className="zq-action zq-action-primary" href={`${acct}/apps/add`}>
              Add
            </a>
          ) : null
        }
        appAddSlot={
          isOwner && app ? (
            <a className="zq-action zq-action-primary" href={`${acct}/apps/add?app=${encodeURIComponent(app)}`}>
              Add
            </a>
          ) : null
        }
        emptyText="No app connected yet."
        what={params.what === "1"}
        linkBase={acct}
        detail={detail}
        startQ={typeof params.q === "string" ? params.q.slice(0, 80) : ""}
        startTags={parseTags(params.tag)}
      />
    </div>
  );
}

import { desc, eq, inArray } from "drizzle-orm";
import { CrumbLast } from "../../../../components/AppShell";
import { oldAddHref } from "../../../../components/AddApp";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AppsView } from "../../../../components/AppsView";
import { db } from "../../../../db";
import { instance, integration, workspace, workspaceInstance } from "../../../../db/schema";
import { hereAccount, requireAccount } from "../../../../lib/guard";
import { APPS_ALL_COOKIE } from "../../../../lib/app-groups";
import { cardsFor, countsByApp } from "../../../../lib/instance-cards";

// The account owns its Dokploy instances (connected once, used by any of
// its workspaces). Each card counts the workspaces that may use it; the
// instance's page decides which.
export default async function AccountInstancesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const acct = await hereAccount();
  const { acct: ws } = await requireAccount();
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
      {params.removed && (
        <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>Instance removed. Its key is deleted from Zeqqat.</span>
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
              Add an app
            </a>
          ) : null
        }
        appAddSlot={
          isOwner && app === "dokploy" ? (
            <a className="zq-action zq-action-primary" href={`${acct}/apps/add?app=dokploy`}>
              Add an instance
            </a>
          ) : null
        }
        emptyText="No app connected yet."
        what={params.what === "1"}
        linkBase={acct}
      />
    </div>
  );
}

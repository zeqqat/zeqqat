import { and, desc, eq, or } from "drizzle-orm";
import { ConnectAppForm } from "../../../../components/ConnectAppForm";
import { ConnectDokployForm } from "../../../../components/ConnectDokployForm";
import { ImportAppForm } from "../../../../components/ImportAppForm";
import { GiveInstance } from "../../../../components/GiveInstance";
import { cookies } from "next/headers";
import { AppsView } from "../../../../components/AppsView";
import { CrumbLast } from "../../../../components/AppShell";
import type { InstanceCard } from "../../../../components/InstanceCards";
import { IntegrationMark } from "../../../../components/Marks";
import { db } from "../../../../db";
import { instance, integration } from "../../../../db/schema";
import { here, requireWorkspace } from "../../../../lib/guard";
import { firstAdminOf } from "../../../../lib/overview";
import { APPS_ALL_COOKIE } from "../../../../lib/app-groups";
import { countsByApp, freshDokploy, instanceCounts, usageByInstance } from "../../../../lib/instance-cards";

import { inWorkspace } from "../../../../lib/instance-scope";
// Every server someone added with a key is an instance of an app (Dokploy).
// This page lists this workspace's apps (components/AppsView.tsx) under a
// head with the count and "Add an app". No
// heading, kicker or explanation: the menu says where you are (UI
// principles 6 and 9). Designed 2026-11-17, variant 32 of the card designs.
export default async function DokployInstancesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const base = await here();
  const { ws } = await requireWorkspace();
  const params = await searchParams;
  const isOwner = ws.role === "owner";
  // Instances belong to the account; only its owners give them out.
  const canGive = ws.orgRole === "owner";
  const adding = params.add === "1";
  const importing = params.add === "app";
  const connectId = typeof params.connect === "string" ? params.connect : null;

  const [rows, connecting] = await Promise.all([
    db
      .select({
        id: instance.id,
        alias: instance.alias,
        baseUrl: instance.baseUrl,
        credential: instance.credential,
        lastStatus: instance.lastStatus,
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
      .where(inWorkspace(ws.workspaceId))
      .orderBy(desc(instance.createdAt)),
    connectId
      ? db
          .select({
            id: integration.id,
            slug: integration.slug,
            name: integration.name,
            logoUrl: integration.logoUrl,
            official: integration.official,
            defaultBaseUrl: integration.defaultBaseUrl,
          })
          .from(integration)
          .where(
            and(
              eq(integration.id, connectId),
              or(eq(integration.official, true), eq(integration.organizationId, ws.organizationId)),
            ),
          )
          .then((r) => r.find((g) => !(g.official && g.slug === "dokploy")))
      : Promise.resolve(undefined),
  ]);

  const ids = rows.map((r) => r.id);
  const [usage, counts, fresh] = await Promise.all([
    usageByInstance(ws.workspaceId, ids),
    instanceCounts(ids),
    freshDokploy(rows.filter((r) => r.appSlug === "dokploy")),
  ]);

  const cards: InstanceCard[] = rows.map((r) => {
    const f = fresh.get(r.id);
    let host = r.baseUrl;
    try {
      host = new URL(r.baseUrl).host;
    } catch {
      // keep the stored address as typed
    }
    return {
      id: r.id,
      name: r.alias,
      host,
      appName: r.appName,
      appSlug: r.appSlug,
      appLogo: r.appLogo,
      status: f?.status ?? r.lastStatus,
      version: f?.version ?? r.lastVersion,
      latest: f?.latest ?? null,
      urls: counts.urls.get(r.id) ?? 0,
      people: counts.people.get(r.id) ?? 0,
      usage: usage.get(r.id) ?? { days: Array(30).fill(0), hours: Array(24).fill(0) },
    };
  });
  const dokployCount = rows.filter((r) => r.appSlug === "dokploy").length;
  const others = canGive
    ? await db
        .select({ id: instance.id, alias: instance.alias, baseUrl: instance.baseUrl, appSlug: integration.slug, appName: integration.name, appLogo: integration.logoUrl })
        .from(instance)
        .innerJoin(integration, eq(integration.id, instance.integrationId))
        .where(eq(instance.organizationId, ws.organizationId))
        .orderBy(desc(instance.createdAt))
        .then((all) => all.filter((a) => !ids.includes(a.id)).map((a) => ({ ...a, host: hostOf(a.baseUrl) })))
    : [];
  const admin = canGive ? null : await firstAdminOf(ws.organizationId, ws.workspaceId);
  const who = admin ? [admin.name, admin.username ? `@${admin.username}` : ""].filter(Boolean).join(" ") : "an owner";
  const formOpen = (adding || importing || !!connecting) && isOwner;
  const app = typeof params.app === "string" && !formOpen ? params.app : null;
  const [totals, jar] = await Promise.all([countsByApp(cards), cookies()]);
  const give = (choices: typeof others, noun: "app" | "instance") =>
    canGive && !formOpen ? <GiveInstance choices={choices} noun={noun} workspace={ws.workspaceSlug} connectHref={`${base}/apps?add=1`} /> : null;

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
      {params.imported && (
        <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>
            {params.updated ? "Updated" : "Added"} <b>@{ws.organizationSlug}/{String(params.imported)}</b> with{" "}
            {String(params.tools ?? 0)} tools. Each tool&apos;s kind (read, create, edit, delete) is guessed from its method
            and name; anything that looks destructive counts as delete. Add an instance below to use it.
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

      {adding && canGive && (
        <section className="zq-panel-box" style={{ marginBottom: 16 }}>
          <h2 className="zq-block-t" style={{ marginBottom: 14 }}>
            {dokployCount ? "Add another Dokploy" : "Add a Dokploy"}
          </h2>
          <ConnectDokployForm next="apps" defaultAlias={dokployCount ? `my-dokploy-${dokployCount + 1}` : "my-dokploy"} />
        </section>
      )}

      {importing && isOwner && (
        <section className="zq-panel-box" style={{ marginBottom: 16 }}>
          <h2 className="zq-block-t" style={{ marginBottom: 14 }}>
            Add an app
          </h2>
          <ImportAppForm
            account={ws.organizationSlug}
            prefill={{
              specUrl: typeof params.spec === "string" ? params.spec : undefined,
              docsUrl: typeof params.docs === "string" ? params.docs : undefined,
              name: typeof params.name === "string" ? params.name : undefined,
            }}
          />
        </section>
      )}

      {connecting && isOwner && (
        <section className="zq-panel-box" style={{ marginBottom: 16 }}>
          <h2 className="zq-block-t" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
            <IntegrationMark slug={connecting.slug} name={connecting.name} logo={connecting.logoUrl} size={20} />
            Connect {connecting.name}
          </h2>
          <ConnectAppForm integrationId={connecting.id} appName={connecting.name} defaultBaseUrl={connecting.defaultBaseUrl} />
        </section>
      )}

      {app && <CrumbLast text={cards.find((c) => c.appSlug === app)?.appName ?? app} />}
      <AppsView
        cards={cards}
        totals={totals}
        app={app}
        initialAll={jar.get(APPS_ALL_COOKIE)?.value === "1"}
        addSlot={give(others, "app")}
        appAddSlot={give(others.filter((o) => o.appSlug === app), "instance")}
        emptyText={
          canGive
            ? `${ws.workspaceSlug} can’t reach any app yet. Add one of @${ws.organizationSlug}’s apps to it.`
            : `${ws.workspaceSlug} can’t reach any app yet. Ask ${who} to add one.`
        }
        what={params.what === "1"}
      />
    </div>
  );
}

function hostOf(u: string) {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
}

import { desc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { AppsView } from "../../../../components/AppsView";
import { CrumbLast } from "../../../../components/AppShell";
import type { InstanceCard } from "../../../../components/InstanceCards";
import { oldAddHref } from "../../../../components/AddApp";
import { redirect } from "next/navigation";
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
  const old = oldAddHref(base, params);
  if (old) redirect(old);

  const rows = await db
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
    .orderBy(desc(instance.createdAt));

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
  const admin = canGive ? null : await firstAdminOf(ws.organizationId, ws.workspaceId);
  const who = admin ? [admin.name, admin.username ? `@${admin.username}` : ""].filter(Boolean).join(" ") : "an owner";
  const app = typeof params.app === "string" ? params.app : null;
  const [totals, jar] = await Promise.all([countsByApp(cards), cookies()]);
  const add = (href: string, noun: "app" | "instance") =>
    canGive ? (
      <a className="zq-action zq-action-primary" href={href}>
        Add an {noun}
      </a>
    ) : null;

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
            and name; anything that looks destructive counts as delete. An account owner connects it before it can be used.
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
        addSlot={add(`${base}/apps/add`, "app")}
        appAddSlot={add(`${base}/apps/add?app=${encodeURIComponent(app ?? "")}`, "instance")}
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

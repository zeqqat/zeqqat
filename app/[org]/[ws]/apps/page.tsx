import { desc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { AppsView } from "../../../../components/AppsView";
import { AppTabs, APP_TABS, appTab } from "../../../../components/AppTabs";
import { CrumbLast } from "../../../../components/AppShell";
import type { InstanceCard } from "../../../../components/InstanceCards";
import { oldAddHref } from "../../../../components/AddApp";
import { redirect } from "next/navigation";
import { db } from "../../../../db";
import { instance, integration } from "../../../../db/schema";
import { here, requireWorkspace } from "../../../../lib/guard";
import { firstAdminOf } from "../../../../lib/overview";
import { parseTags } from "../../../../lib/app-find";
import { APPS_ALL_COOKIE } from "../../../../lib/app-groups";
import { countsByApp, freshDokploy, instanceCounts, usageByInstance } from "../../../../lib/instance-cards";
import { appActivity } from "../../../../lib/instance-page";
import { integrationCards, integrationTools, KINDS, type Kind } from "../../../../lib/integrations";
import { reviewableOrgIds } from "../../../../lib/feedback";

import { inWorkspace } from "../../../../lib/instance-scope";
// Every server someone added with a key is an instance of an app (Dokploy).
// This page lists this workspace's apps (components/AppsView.tsx) under a
// head with the count and "Add an app". No
// heading, kicker or explanation: the menu says where you are (UI
// principles 6 and 9). Designed 2026-11-17, variant 32 of the card designs.
// A server component renders once per request, so reading the clock here
// is fine; the client gets this time so "2m ago" matches on both sides.
function requestTime() {
  return Date.now();
}

export default async function DokployInstancesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const base = await here();
  const { user, ws } = await requireWorkspace();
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
      integrationId: integration.id,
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
  const add = (href: string) =>
    canGive ? (
      <a className="zq-action zq-action-primary" href={href}>
        Add
      </a>
    ) : null;

  // One app's page: its card, then tabs. Each tab loads only what it shows.
  const mine = app ? rows.filter((r) => r.appSlug === app) : [];
  const tab = appTab(params.tab, APP_TABS);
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
    const activity = tab === "calls" || tab === "connected" ? await appActivity(ws.workspaceId, mine.map((r) => r.id)) : null;
    detail = (
      <AppTabs
        slug={app!}
        tab={tab}
        cards={cards.filter((c) => c.appSlug === app)}
        addHref={canGive ? `${base}/apps/add?app=${encodeURIComponent(app!)}` : null}
        tools={tools}
        activity={activity}
        now={requestTime()}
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
        addSlot={add(`${base}/apps/add`)}
        appAddSlot={add(`${base}/apps/add?app=${encodeURIComponent(app ?? "")}`)}
        emptyText={
          canGive
            ? `${ws.workspaceSlug} can’t reach any app yet. Add one of @${ws.organizationSlug}’s apps to it.`
            : `${ws.workspaceSlug} can’t reach any app yet. Ask ${who} to add one.`
        }
        what={params.what === "1"}
        detail={detail}
        startQ={typeof params.q === "string" ? params.q.slice(0, 80) : ""}
        startTags={parseTags(params.tag)}
      />
    </div>
  );
}

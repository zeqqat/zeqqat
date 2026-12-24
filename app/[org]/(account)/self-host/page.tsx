import { and, eq, inArray } from "drizzle-orm";
import { SelfHostChoice } from "../../../../components/SelfHostChoice";
import { SelfHostFlow } from "../../../../components/SelfHostFlow";
import { db } from "../../../../db";
import { instance, integration, user, workspace, workspaceInstance } from "../../../../db/schema";
import { siteHost } from "../../../../lib/edition";
import { accountHref, requireOrgOwner } from "../../../../lib/guard";
import { installsOf, isRecent } from "../../../../lib/selfhost-installs";
import { personalAccountOf } from "../../../../lib/setup";

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

// Run your own Zeqqat: pick where. A connected Dokploy gets it with one
// click (?on=dokploy, components/SelfHostFlow.tsx); Coolify and Docker have
// their own guides. An install still worth showing (not claimed yet, or
// claimed this week) opens straight away. Owners only.
export default async function SelfHostPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user: me, acct } = await requireOrgOwner();
  const rows = await db
    .select({
      id: instance.id,
      alias: instance.alias,
      baseUrl: instance.baseUrl,
      keyHint: instance.keyHint,
      createdAt: instance.createdAt,
      addedBy: user.name,
    })
    .from(instance)
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .leftJoin(user, eq(user.id, instance.createdByUserId))
    .where(and(eq(instance.organizationId, acct.organizationId), eq(integration.slug, "dokploy")));
  const { on } = await searchParams;
  const here = accountHref(acct, "/self-host");
  const last = (await installsOf(acct.organizationId)).find((i) => isRecent(i));
  if (rows.length === 0 || !(on === "dokploy" || (last && on !== "choose"))) {
    return <SelfHostChoice dokployHref={rows.length ? `${here}?on=dokploy` : accountHref(acct, "/apps/add?app=dokploy")} hasDokploy={rows.length > 0} />;
  }

  const used = await db
    .select({ inst: workspaceInstance.instanceId, ws: workspace.id })
    .from(workspaceInstance)
    .innerJoin(workspace, eq(workspace.id, workspaceInstance.workspaceId))
    .where(inArray(workspaceInstance.instanceId, rows.map((r) => r.id)));
  const own = await personalAccountOf(me.id);
  const [u] = await db.select({ name: user.name, image: user.image }).from(user).where(eq(user.id, me.id));

  const instances = rows.map((r) => ({
    id: r.id,
    alias: r.alias,
    host: r.baseUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
    keyHint: r.keyHint,
    added: `Added ${day(r.createdAt)}${r.addedBy ? ` by ${r.addedBy}` : ""}`,
    workspaces: used.filter((x) => x.inst === r.id).length,
  }));
  const saved = last
    ? {
        installId: last.id,
        address: last.address,
        claimUrl: last.claimUrl,
        claimToken: last.claimToken,
        claimedOn: last.claimedAt ? day(last.claimedAt) : null,
        ownKey: last.ownKey,
        keyChoice: last.keyChoice ?? (last.keyDeletedAt ? "deleted" : null),
        instanceId: last.instanceId,
        alias: last.instanceAlias ?? "",
        keyHint: last.keyHint,
        workspaces: instances.find((i) => i.id === last.instanceId)?.workspaces ?? 0,
      }
    : null;
  return (
    <>
      <p className="zq-ob-back" style={{ margin: "0 0 14px" }}>
        <a className="zq-textlink" href={`${here}?on=choose`}>
          Run it somewhere else
        </a>
      </p>
      <SelfHostFlow
        saved={saved}
        instances={instances}
        siteHost={siteHost()}
        owner={{ id: me.id, name: u?.name || own?.slug || "", username: own?.slug ?? acct.organizationSlug, image: u?.image ?? null }}
      />
    </>
  );
}

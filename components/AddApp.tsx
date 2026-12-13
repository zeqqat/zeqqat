import { and, asc, desc, eq, ne, or } from "drizzle-orm";
import { db } from "../db";
import { instance, integration, workspaceInstance } from "../db/schema";
import { giveInstancesAction } from "../lib/actions/instances";
import { ConnectAppForm } from "./ConnectAppForm";
import { ConnectDokployForm } from "./ConnectDokployForm";
import { CrumbTrail } from "./AppShell";
import { ImportAppForm } from "./ImportAppForm";
import { IntegrationMark } from "./Marks";

// The page behind "Add an app" (/apps/add), for the account and for one
// workspace of it. It lists what can be connected; picking one (?app=) shows
// its form, and ?from=link adds a new app from its OpenAPI spec. In a
// workspace it also offers the account's instances the workspace can't use
// yet.
type Params = Record<string, string | string[] | undefined>;

const text = (v: Params[string]) => (typeof v === "string" ? v : undefined);

function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export async function AddApp({
  base,
  account,
  organizationId,
  workspace,
  canConnect,
  canImport,
  params,
}: {
  // Where this level's pages live: /<account> or /<account>/<workspace>.
  base: string;
  account: string;
  organizationId: string;
  workspace: { id: string; slug: string } | null;
  // Connecting and handing out instances is for account owners.
  canConnect: boolean;
  canImport: boolean;
  params: Params;
}) {
  const [apps, mine, given] = await Promise.all([
    db
      .select({
        id: integration.id,
        slug: integration.slug,
        name: integration.name,
        logoUrl: integration.logoUrl,
        defaultBaseUrl: integration.defaultBaseUrl,
      })
      .from(integration)
      .where(and(ne(integration.slug, "dokploy"), or(eq(integration.official, true), eq(integration.organizationId, organizationId))))
      .orderBy(asc(integration.name)),
    db
      .select({ id: instance.id, alias: instance.alias, baseUrl: instance.baseUrl, appSlug: integration.slug, appName: integration.name, appLogo: integration.logoUrl })
      .from(instance)
      .innerJoin(integration, eq(integration.id, instance.integrationId))
      .where(eq(instance.organizationId, organizationId))
      .orderBy(desc(instance.createdAt)),
    workspace
      ? db.select({ instanceId: workspaceInstance.instanceId }).from(workspaceInstance).where(eq(workspaceInstance.workspaceId, workspace.id))
      : Promise.resolve([]),
  ]);

  const fromLink = canImport && params.from === "link";
  const slug = canConnect && !fromLink ? text(params.app) : undefined;
  const dokploy = slug === "dokploy";
  const picked = slug && !dokploy ? apps.find((a) => a.slug === slug) : undefined;
  const picking = !fromLink && !dokploy && !picked;
  const inWorkspaceIds = new Set(given.map((g) => g.instanceId));
  const unused =
    workspace && canConnect && !fromLink
      ? mine.filter((i) => !inWorkspaceIds.has(i.id) && (picking || i.appSlug === slug))
      : [];
  const dokployCount = mine.filter((i) => i.appSlug === "dokploy").length;
  const here = dokploy ? "Dokploy" : picked ? picked.name : fromLink ? "From a link" : null;

  return (
    <div className="zq-add">
      <CrumbTrail items={here ? [{ text: "Add an app", href: `${base}/apps/add` }, { text: here }] : [{ text: "Add an app" }]} />

      {params.imported && picked && (
        <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>
            {params.updated ? "Updated" : "Added"} <b>@{account}/{picked.slug}</b> with {text(params.tools) ?? 0} tools. Each tool&apos;s kind (read,
            create, edit, delete) is guessed from its method and name; anything that looks destructive counts as delete. Connect it below to use it.
          </span>
        </div>
      )}

      {workspace && unused.length > 0 && (
        <section className="zq-add-part">
          <h2 className="zq-add-h">Already connected in {account}</h2>
          <form action={giveInstancesAction}>
            <div className="zq-ipick-list">
              {unused.map((i) => (
                <label key={i.id} className="zq-ipick">
                  <input type="checkbox" name="instance_id" value={i.id} />
                  <IntegrationMark slug={i.appSlug} name={i.appName} logo={i.appLogo} size={16} />
                  <span className="t">
                    <b>{i.alias}</b>
                    <small>{hostOf(i.baseUrl)}</small>
                  </span>
                </label>
              ))}
            </div>
            <div className="zq-give-foot">
              <button type="submit" className="zq-action zq-action-primary">
                Add to {workspace.slug}
              </button>
            </div>
          </form>
        </section>
      )}

      {picking && (
        <section className="zq-add-part">
          {unused.length > 0 && <h2 className="zq-add-h">Connect a new one</h2>}
          <div className="zq-add-list">
            {canConnect && (
              <a className="zq-add-row" href={`${base}/apps/add?app=dokploy`}>
                <IntegrationMark slug="dokploy" name="Dokploy" logo={null} size={24} />
                <span className="t">
                  <b>Dokploy</b>
                  <small>Its address and an API key</small>
                </span>
              </a>
            )}
            {canConnect &&
              apps.map((a) => (
                <a key={a.id} className="zq-add-row" href={`${base}/apps/add?app=${encodeURIComponent(a.slug)}`}>
                  <IntegrationMark slug={a.slug} name={a.name} logo={a.logoUrl} size={24} />
                  <span className="t">
                    <b>{a.name}</b>
                    <small>Its address and a key</small>
                  </span>
                </a>
              ))}
            {canImport && (
              <a className="zq-add-row zq-add-row-new" href={`${base}/apps/add?from=link`}>
                <span className="zq-add-plus" aria-hidden="true">
                  +
                </span>
                <span className="t">
                  <b>Another app</b>
                  <small>From a link to its OpenAPI spec</small>
                </span>
              </a>
            )}
          </div>
        </section>
      )}

      {(dokploy || picked) && (
        <section className="zq-add-part">
          {unused.length > 0 && <h2 className="zq-add-h">Connect a new one</h2>}
          {dokploy ? (
            <ConnectDokployForm next={workspace ? "apps" : "account"} defaultAlias={dokployCount ? `my-dokploy-${dokployCount + 1}` : "my-dokploy"} />
          ) : (
            <ConnectAppForm
              key={picked!.id}
              next={workspace ? "apps" : "account"}
              integrationId={picked!.id}
              appName={picked!.name}
              defaultBaseUrl={picked!.defaultBaseUrl}
            />
          )}
        </section>
      )}

      {fromLink && (
        <ImportAppForm
          next={workspace ? "apps" : "account"}
          account={account}
          prefill={{ specUrl: text(params.spec), docsUrl: text(params.docs), name: text(params.name) }}
        />
      )}
    </div>
  );
}

// Older links opened the forms on the Apps page itself (?add=1, ?add=app,
// ?connect=). Where they go now.
export function oldAddHref(base: string, params: Params): string | null {
  const add = text(params.add);
  if (!add && !text(params.connect)) return null;
  if (add === "app") {
    const q = new URLSearchParams({ from: "link" });
    for (const k of ["spec", "docs", "name"]) {
      const v = text(params[k]);
      if (v) q.set(k, v);
    }
    return `${base}/apps/add?${q}`;
  }
  return `${base}/apps/add`;
}

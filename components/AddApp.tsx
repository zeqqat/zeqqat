import { and, asc, desc, eq, inArray, ne, or } from "drizzle-orm";
import { db } from "../db";
import { instance, integration, organization, workspaceInstance } from "../db/schema";
import { giveInstancesAction } from "../lib/actions/instances";
import { removeAppAction } from "../lib/actions/integrations";
import { parseTags } from "../lib/app-find";
import { CONNECT_HINTS, GENERIC_MCP_HINTS, MCP_PRESETS } from "../lib/app-presets";
import type { Next } from "../lib/connect-place";
import { zeqqatCatalogFor } from "../lib/catalog-owner";
import { paidFor, STUDIO_SLUG } from "../lib/paid/settings";
import { getServerSession } from "../lib/session";
import { githubInstallUrl, OAUTH_APPS, oauthClient, YOUTUBE_RULES, YOUTUBE_SLUG, youtubeFor } from "../lib/oauth-apps";
import { AddAppList } from "./AddAppList";
import { ConnectAppForm } from "./ConnectAppForm";
import { ConnectDokployForm } from "./ConnectDokployForm";
import { ConnectMcpForm } from "./ConnectMcpForm";
import { CrumbTrail } from "./AppShell";
import { ImportAppForm } from "./ImportAppForm";
import { IntegrationMark } from "./Marks";

// The page behind "Add" (/apps/add), for the account and for one
// workspace of it. It lists what can be connected; picking one (?app=) shows
// its form, and ?from=link adds a new app from its OpenAPI spec. In a
// workspace it also offers the account's instances the workspace can't use
// yet. With `first` it is the overview of a workspace with no app
// (components/Onboarding.tsx).
type Params = Record<string, string | string[] | undefined>;

// What signing in gives Zeqqat, said under the button.
const ACCESS_LINE: Record<string, string> = {
  github: "You approve Zeqqat on GitHub, then pick which repositories it may reach. No token to copy.",
  google_analytics: "You approve read-only access to your Google Analytics reports and settings. No key to copy.",
  search_console:
    "You approve access to your Search Console sites: search performance, URL inspection, and adding sitemaps. No key to copy.",
  youtube:
    "You approve access to one YouTube channel: its videos and numbers, uploading, and changing videos. Deleting stays off until you allow it. No key to copy. More than one channel? On Google's page pick the channel, not your email address. It can be listed under an older name.",
  openrouter: "You approve on OpenRouter, and it makes a key for Zeqqat on your own account. What runs is paid with your credits. No key to copy.",
};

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
  first = false,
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
  first?: boolean;
}) {
  const next: Next = first ? "overview" : workspace ? "apps" : "account";
  // The page this is on: ?app= picks one on the same page.
  const page = first ? base : `${base}/apps/add`;
  // On zeqqat.com the operator's new apps go into @zeqqat (lib/catalog-owner.ts),
  // so its apps are theirs to connect too.
  const session = await getServerSession();
  const zeqqat = session?.user ? await zeqqatCatalogFor(session.user.id, organizationId) : null;
  const catalogs = zeqqat ? [organizationId, zeqqat.organizationId] : [organizationId];
  const catalogChoice = zeqqat ? { zeqqat: zeqqat.organizationSlug, account } : null;
  const [everyApp, mine, given] = await Promise.all([
    db
      .select({
        id: integration.id,
        slug: integration.slug,
        name: integration.name,
        logoUrl: integration.logoUrl,
        defaultBaseUrl: integration.defaultBaseUrl,
        official: integration.official,
        mcpPath: integration.mcpPath,
        organizationId: integration.organizationId,
        orgSlug: organization.slug,
      })
      .from(integration)
      .innerJoin(organization, eq(organization.id, integration.organizationId))
      .where(and(ne(integration.slug, "dokploy"), or(eq(integration.official, true), inArray(integration.organizationId, catalogs))))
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

  // Zeqqat Studio is only there while this account can pay Zeqqat, and YouTube
  // while it has a Google client for it and this account may use it.
  const apps = everyApp.filter((a) => !a.official || ((a.slug !== STUDIO_SLUG || paidFor(account)) && (a.slug !== YOUTUBE_SLUG || youtubeFor(account))));

  const fromLink = canImport && params.from === "link";
  // A new app from its MCP link adds to the account's catalog and connects
  // it in one go, so it's for those who may connect.
  const fromMcp = canConnect && params.from === "mcp";
  const slug = canConnect && !fromLink && !fromMcp ? text(params.app) : undefined;
  const dokploy = slug === "dokploy";
  const picked = slug && !dokploy ? apps.find((a) => a.slug === slug) : undefined;
  // Apps reached through their MCP server that nobody here has added yet.
  const presets = MCP_PRESETS.filter((p) => !apps.some((a) => a.slug === p.slug));
  const preset = slug && !picked ? presets.find((p) => p.slug === slug) : undefined;
  const picking = !fromLink && !fromMcp && !dokploy && !picked && !preset;
  const inWorkspaceIds = new Set(given.map((g) => g.instanceId));
  const unused =
    workspace && canConnect && !fromLink
      ? mine.filter((i) => !inWorkspaceIds.has(i.id) && (picking || i.appSlug === slug))
      : [];
  const dokployCount = mine.filter((i) => i.appSlug === "dokploy").length;
  const here = dokploy
    ? "Dokploy"
    : picked
      ? picked.name
      : preset
        ? preset.name
        : fromLink
          ? "From a link"
          : fromMcp
            ? "From an MCP link"
            : null;
  // The account's own apps (not official) that no instance uses can be
  // removed, by an owner, from the account level.
  const removable =
    !workspace && canConnect && !!picked && !picked.official && picked.organizationId === organizationId && !mine.some((i) => i.appSlug === picked?.slug);
  const hintsFor = (a: { slug: string; official: boolean; mcpPath: string | null }) =>
    a.official || a.mcpPath ? CONNECT_HINTS[a.slug] : undefined;
  // Official apps connected by signing in (lib/oauth-apps.ts).
  const signInFor = (a: { slug: string; official: boolean }) => {
    const app = a.official ? OAUTH_APPS[a.slug] : undefined;
    if (!app) return undefined;
    const install = app.provider === "github" ? githubInstallUrl() : null;
    return {
      label: app.label,
      ready: Boolean(oauthClient(app.provider)),
      installUrl: install,
      access: ACCESS_LINE[a.slug] ?? "",
      youtube: a.slug === YOUTUBE_SLUG ? YOUTUBE_RULES : null,
    };
  };

  // Every app that can be connected, by name.
  const rows = canConnect
    ? [
        { slug: "dokploy", name: "Dokploy", logo: null as string | null, how: "Its address and an API key" },
        ...apps.map((a) => ({ slug: a.slug, name: a.name, logo: a.logoUrl, how: hintsFor(a)?.row ?? (a.mcpPath ? "Its MCP link and a key" : "Its address and a key") })),
        ...presets.map((p) => ({ slug: p.slug, name: p.name, logo: p.logo as string | null, how: CONNECT_HINTS[p.slug]?.row ?? "Its MCP link and a key" })),
      ].sort((a, b) => a.name.localeCompare(b.name))
    : [];

  return (
    <div className={first ? "zq-ob-add" : "zq-add"}>
      {first ? (
        <>
          <h1 className="zq-h">
            {picking ? "Connect your first app" : here && !fromLink && !fromMcp ? `Connect ${here}` : "Connect your app"}
            <span className="dot">.</span>
          </h1>
          {!picking && (
            <p className="zq-ob-back">
              <a className="zq-textlink" href={page}>
                See all apps
              </a>
            </p>
          )}
        </>
      ) : (
        <CrumbTrail items={here ? [{ text: "Add", href: page }, { text: here }] : [{ text: "Add" }]} />
      )}

      {params.imported && picked && (
        <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
          <span className="ic" aria-hidden="true">
            ✓
          </span>
          <span>
            {params.updated ? "Updated" : "Added"} <b>@{picked.orgSlug}/{picked.slug}</b> with {text(params.tools) ?? 0} tools. Each tool&apos;s kind (read,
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
          <AddAppList
            rows={rows}
            page={page}
            startQ={text(params.q)?.slice(0, 80) ?? ""}
            startTags={parseTags(params.tag)}
            after={
              <>
                {canImport && (
                  <a className="zq-add-row zq-add-row-new" href={`${page}?from=link`}>
                    <span className="zq-add-plus" aria-hidden="true">
                      +
                    </span>
                    <span className="t">
                      <b>Another app</b>
                      <small>From a link to its OpenAPI spec</small>
                    </span>
                  </a>
                )}
                {canConnect && (
                  <a className="zq-add-row zq-add-row-new" href={`${page}?from=mcp`}>
                    <span className="zq-add-plus" aria-hidden="true">
                      +
                    </span>
                    <span className="t">
                      <b>Another app</b>
                      <small>From its MCP link</small>
                    </span>
                  </a>
                )}
              </>
            }
          />
        </section>
      )}

      {(dokploy || picked || preset || fromMcp) && (
        <section className="zq-add-part">
          {unused.length > 0 && <h2 className="zq-add-h">Connect a new one</h2>}
          {dokploy ? (
            <ConnectDokployForm next={next} defaultAlias={dokployCount ? `my-dokploy-${dokployCount + 1}` : "my-dokploy"} />
          ) : picked && !picked.mcpPath ? (
            <ConnectAppForm
              key={picked.id}
              next={next}
              integrationId={picked.id}
              appName={picked.name}
              defaultBaseUrl={picked.defaultBaseUrl}
              hints={hintsFor(picked)}
              signIn={signInFor(picked)}
              signInError={text(params.signin)}
              signInHas={text(params.has)}
            />
          ) : picked ? (
            <ConnectMcpForm
              key={picked.id}
              next={next}
              integrationId={picked.id}
              appName={picked.name}
              defaultMcpUrl={picked.defaultBaseUrl}
              hints={CONNECT_HINTS[picked.slug] ?? GENERIC_MCP_HINTS}
              signInError={text(params.signin)}
              signInHas={text(params.has)}
            />
          ) : preset ? (
            <ConnectMcpForm
              key={preset.slug}
              next={next}
              preset={preset.slug}
              defaultMcpUrl={preset.url}
              appName={preset.name}
              hints={CONNECT_HINTS[preset.slug] ?? GENERIC_MCP_HINTS}
              signInError={text(params.signin)}
              signInHas={text(params.has)}
              catalogChoice={catalogChoice}
            />
          ) : (
            <ConnectMcpForm
              key="mcp"
              next={next}
              appName={null}
              hints={GENERIC_MCP_HINTS}
              signInError={text(params.signin)}
              signInHas={text(params.has)}
              catalogChoice={catalogChoice}
            />
          )}
        </section>
      )}

      {removable && picked && (
        <section className="zq-add-part">
          <h2 className="zq-add-h">Remove {picked.name}</h2>
          <form action={removeAppAction} className="zq-remove-app">
            <p className="zq-note">
              {picked.name} was added by @{account} and no instance uses it. Removing it deletes its tools from Zeqqat and takes it off this list and your public
              page. Past calls stay in Activity.
            </p>
            <input type="hidden" name="integration_id" value={picked.id} />
            <input className="zq-input" name="confirm" placeholder={`Type ${picked.slug} to confirm`} autoComplete="off" aria-label={`Type ${picked.slug} to confirm`} />
            {params.remove === "confirm" && <p className="zq-form-err">Type {picked.slug} to confirm.</p>}
            <button type="submit" className="zq-action zq-action-sm zq-action-danger" style={{ marginTop: 8 }}>
              Remove {picked.name}
            </button>
          </form>
        </section>
      )}
      {params.remove === "in_use" && picked && (
        <p className="zq-form-err">{picked.name} still has an instance. Remove its instances first.</p>
      )}

      {fromLink && (
        <ImportAppForm
          next={next}
          account={account}
          catalogChoice={catalogChoice}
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

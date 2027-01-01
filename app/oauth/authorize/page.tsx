import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ConsentButtons, SignInButtons, SwitchAccount } from "../../../components/ConsentControls";
import { AgentMark, agentName } from "../../../components/Marks";
import { PasteBackConsent, PasteConnected, PasteConnectedBefore } from "../../../components/PasteBack";
import { PublicHeader } from "../../../components/PublicHeader";
import { RememberAiClient } from "../../../components/SignupBeacon";
import { db } from "../../../db";
import { workspace } from "../../../db/schema";
import { authorizeAction, denyAction } from "../../../lib/actions/authorize";
import { signInProviders } from "../../../lib/auth";
import { publicUrl } from "../../../lib/env";
import { accessLine } from "../../../lib/access-line";
import { sunsetState } from "../../../lib/connections";
import { connectedBefore, connectionFromResource, getClientByClientId, signInDone, validateRedirectUri } from "../../../lib/oauth";
import { isFixedResource, usableConnections } from "../../../lib/fixed-mcp";
import { makeFirstMcpUrlAction } from "../../../lib/actions/fixed-mcp";
import { pastesBack, takesPaste } from "../../../lib/paste-back";
import { clientIp, rateLimit } from "../../../lib/rate-limit";
import { getServerSession } from "../../../lib/session";
import { signInErrorText } from "../../../lib/sign-in-errors";
import { homePathFor, mayUseConnection, workspaceRoleFor } from "../../../lib/workspace";

// Capped host — this is the CIMD client_id URL's host, derived by us in
// lib/oauth.ts, never the document's own self-asserted client_name.
function clientHost(name: string | undefined): string {
  const fallback = "An application";
  if (!name) return fallback;
  const trimmed = name.trim().slice(0, 40);
  return trimmed || fallback;
}

function errorPage(title: string, detail: string) {
  return (
    <div className="zq">
      <PublicHeader />
      <div className="zq-auth-wrap">
        <div className="zq-card">
          <h1 className="zq-card-h">{title}</h1>
          <p className="zq-card-p">{detail}</p>
        </div>
      </div>
    </div>
  );
}

function Shell({ host, children }: { host: string; children: React.ReactNode }) {
  return (
    <div className="zq">
      <PublicHeader />
      <RememberAiClient host={host} />
      <div className="zq-auth-wrap">
        <div className="zq-card zq-consent">
          <div className="zq-requester">
            <span className="zq-requester-mark">
              <AgentMark host={host} size={28} />
            </span>
            <span className="zq-requester-arrow" aria-hidden="true">
              →
            </span>
            <span className="zq-logo" aria-hidden="true">
              Z
            </span>
          </div>
          <h1 className="zq-card-h">Connect {agentName(host)} to Zeqqat</h1>
          {children}
        </div>
      </div>
    </div>
  );
}

// What the token will be limited to: org, workspace, connection and, once
// we know who is signing in, what they can do there. Signed out, the role
// isn't known yet, so Access is left off.
function Scope({
  host,
  orgSlug,
  workspaceName,
  connectionName,
  access,
}: {
  host: string;
  orgSlug: string;
  workspaceName: string;
  connectionName: string;
  access?: string;
}) {
  return (
    <>
      <p className="zq-consent-sub">{agentName(host)} can only reach:</p>
      <dl className="zq-consent-scope">
        <dt>Org</dt>
        <dd>{orgSlug}</dd>
        <dt>Workspace</dt>
        <dd>{workspaceName}</dd>
        <dt>MCP URL</dt>
        <dd className="zq-consent-url">
          {connectionName.split("/").map((part, i, all) => (
            <span key={i}>
              {part}
              {i < all.length - 1 && (
                <>
                  /{i >= 2 && <wbr />}
                </>
              )}
            </span>
          ))}
        </dd>
        {access && (
          <>
            <dt>Access</dt>
            <dd className="zq-consent-access">{access}</dd>
          </>
        )}
      </dl>
    </>
  );
}

export const metadata = { title: "Connect an agent", robots: { index: false, follow: false } };

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const get = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);

  const clientId = get("client_id");
  const redirectUri = get("redirect_uri");
  const state = get("state") ?? "";
  const codeChallenge = get("code_challenge");
  const codeChallengeMethod = get("code_challenge_method");
  const scope = get("scope") ?? "mcp";

  if (!clientId || !redirectUri) {
    return errorPage("Missing parameters", "client_id and redirect_uri are both required.");
  }

  // A CIMD client_id makes this page fetch a URL an anonymous visitor
  // chose — rate limited per IP so that isn't a free way to make this
  // server issue arbitrary outbound requests on demand.
  const ip = clientIp(await headers());
  if (!(await rateLimit(`authorize:${ip}`, 20, 60_000))) {
    return errorPage("Too many requests", "Try again in a minute.");
  }

  const client = await getClientByClientId(clientId);
  if (!client) {
    return errorPage(
      "Couldn't verify this client",
      "Zeqqat doesn't know this client_id. It must be an https:// URL to a Client ID Metadata Document Zeqqat can reach, or an id from /oauth/register. Remove Zeqqat from your agent and add it again.",
    );
  }

  // redirect_uri is checked before anything else can happen with it — an
  // unregistered redirect_uri never gets a redirect back to it, even to
  // report an error (that would be an open redirect).
  if (!validateRedirectUri(client, redirectUri)) {
    return errorPage("Redirect URI not recognized", "This redirect_uri wasn't registered for this client.");
  }

  // From here on, redirect_uri is trusted, so remaining validation errors
  // go back to the client as an error redirect rather than a dead end.
  if (codeChallengeMethod !== "S256" || !codeChallenge) {
    const url = new URL(redirectUri);
    url.searchParams.set("error", "invalid_request");
    url.searchParams.set("error_description", "PKCE S256 code_challenge is required");
    if (state) url.searchParams.set("state", state);
    redirect(url.toString());
  }

  const host = clientHost(client.clientName);
  // A failed sign-in comes back here with ?error=; keep it out of the URL we
  // hand to the next attempt so errors don't pile up.
  const { error: signInError, ...authParams } = params as Record<string, string>;
  const currentUrl = `/oauth/authorize?${new URLSearchParams(authParams).toString()}`;
  const errorText = signInErrorText(typeof signInError === "string" ? signInError : undefined);
  const session = await getServerSession();

  // An app its person pastes the address back into: once it got in, opening or
  // refreshing this page says so instead of asking again.
  const byHand = pastesBack(client.clientName, redirectUri);
  const signIn = { oauthClientId: client.id, codeChallenge };
  if (byHand && session?.user && (await signInDone(signIn, session.user.id))) {
    return (
      <Shell host={host}>
        <PasteConnected agent={agentName(host)} home={await homePathFor(session.user.id)} />
      </Shell>
    );
  }

  const hidden = (
    <>
      <input type="hidden" name="oauth_client_id" value={client.id} />
      <input type="hidden" name="redirect_uri" value={redirectUri} />
      <input type="hidden" name="state" value={state} />
      <input type="hidden" name="code_challenge" value={codeChallenge} />
      <input type="hidden" name="scope" value={scope} />
    </>
  );

  const who = session?.user ? (
    <p className="zq-consent-who">
      Signed in as {session.user.email || session.user.name} · <SwitchAccount />
    </p>
  ) : null;

  // Allow and Cancel, the same for both kinds of address below.
  const consent = (fields: React.ReactNode, before = false) =>
    byHand ? (
      <PasteBackConsent agent={agentName(host)} signIn={signIn} before={before} after={who}>
        {hidden}
        {fields}
      </PasteBackConsent>
    ) : (
      <>
        <form action={authorizeAction}>
          {hidden}
          {fields}
          <ConsentButtons denyAction={denyAction} />
        </form>
        {takesPaste(client.clientName, redirectUri) && (
          <p className="zq-consent-who">If the next page doesn&apos;t load, copy its address and paste it where you started this sign-in.</p>
        )}
        {who}
      </>
    );

  // The same app may be connected from an earlier sign-in. Then the page says
  // that first, and never that this sign-in worked. For apps that are pasted
  // back to only: every other app's browser leaves this page by itself.
  const earlier = async (urls: { id: string; name: string }[]) => {
    if (!byHand || !session?.user) return null;
    const id = await connectedBefore(client, session.user.id, urls.map((u) => u.id));
    const url = urls.find((u) => u.id === id);
    return url ? { mcpUrl: url.name, home: await homePathFor(session.user.id) } : null;
  };
  const withEarlier = (before: { mcpUrl: string; home: string } | null, body: React.ReactNode) =>
    before ? (
      <PasteConnectedBefore agent={agentName(host)} {...before}>
        {body}
      </PasteConnectedBefore>
    ) : (
      body
    );

  // Signing in through the fixed address, zeqqat.com/mcp (lib/fixed-mcp.ts):
  // the person picks which of their MCP URLs the agent gets.
  if (isFixedResource(get("resource"))) {
    if (!session?.user) {
      return (
        <Shell host={host}>
          <p className="zq-consent-sub">Sign in or create your Zeqqat account. {agentName(host)} gets your MCP URL, never your keys.</p>
          <SignInButtons providers={signInProviders} callbackURL={currentUrl} error={errorText} />
        </Shell>
      );
    }
    const choices = await usableConnections(session.user.id);
    if (choices.length === 0) {
      return (
        <Shell host={host}>
          <p className="zq-consent-sub">
            You don&apos;t have an MCP URL yet. Zeqqat makes your first one now, in a workspace called default. Add your apps to it after
            you&apos;re in.
          </p>
          <form action={makeFirstMcpUrlAction}>
            <input type="hidden" name="back" value={currentUrl} />
            <button type="submit" className="zq-action zq-action-primary" style={{ width: "100%" }}>
              Make my MCP URL
            </button>
          </form>
          {who}
        </Shell>
      );
    }
    const before = await earlier(choices);
    return (
      <Shell host={host}>
        {withEarlier(
          before,
          <>
            <p className="zq-consent-sub">
              {choices.length === 1 ? `${agentName(host)} can only reach this MCP URL:` : `Which MCP URL should ${agentName(host)} use?`}
            </p>
            {consent(
              <div className="zq-consent-choices">
                {choices.map((c, i) => (
                  <label key={c.id} className="zq-consent-choice">
                    <input type="radio" name="connection_id" value={c.id} defaultChecked={i === 0} />
                    <span>
                      <b>{c.name}</b> <span className="zq-consent-ws">in {c.workspaceName}</span>
                      <span className="zq-consent-url">{c.url}</span>
                    </span>
                  </label>
                ))}
              </div>,
              !!before,
            )}
          </>,
        )}
      </Shell>
    );
  }

  // Signing in for a connection URL (RFC 8707 `resource`). The URL fixes
  // the org, workspace and connection, so there is nothing to choose here.
  const conn = await connectionFromResource(get("resource"));
  // During a sunset's warning period sign-in still works; after the
  // cutoff the connection serves no tools, so there's nothing to sign in to.
  const cutOff = conn ? sunsetState(conn) === "cutoff" : false;
  if (conn && (cutOff || conn.authMode !== "members")) {
    return errorPage("This MCP URL doesn't take sign-ins", cutOff ? "It has been turned off." : "It's public, so it needs no sign-in.");
  }
  if (conn) {
    const ws = await db.query.workspace.findFirst({ where: eq(workspace.id, conn.workspaceId) });
    const scope = { host, orgSlug: conn.orgSlug, workspaceName: ws?.name ?? "Workspace", connectionName: conn.url };

    if (!session?.user) {
      return (
        <Shell host={host}>
          <Scope {...scope} />
          <SignInButtons providers={signInProviders} callbackURL={currentUrl} error={errorText} />
        </Shell>
      );
    }

    const role = await workspaceRoleFor(session.user.id, conn.workspaceId);
    if (role && !(await mayUseConnection(session.user.id, conn.id, conn.workspaceId))) {
      return errorPage("You haven't been given this MCP URL", `Ask one of the admins of @${conn.orgSlug} to add you to ${conn.name}.`);
    }
    if (!role) {
      return errorPage(
        "You're not in this workspace",
        `${conn.name} belongs to a workspace in @${conn.orgSlug} that ${session.user.email} hasn't been added to. Ask one of its admins to add you.`,
      );
    }

    const access = (await accessLine(conn.id, conn.workspaceId, role)) ?? "Nothing yet. An admin adds instances to this MCP URL.";

    const before = await earlier([conn]);
    return (
      <Shell host={host}>
        {withEarlier(
          before,
          <>
            <Scope {...scope} access={access} />
            {consent(<input type="hidden" name="connection_id" value={conn.id} />, !!before)}
          </>,
        )}
      </Shell>
    );
  }

  // No connection named: the bare /mcp endpoint is retired, so every
  // sign-in is for one connection URL (naming doc v2, sections 6 and 9).
  return errorPage(
    "Sign in from an MCP URL",
    `This sign-in doesn't say which Zeqqat connection it's for. Add the connection URL from your workspace (it looks like ${new URL(publicUrl()).host}/<org>/mcp/<name>/<id>) to your agent and sign in from there.`,
  );
}

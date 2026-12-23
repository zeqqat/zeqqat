import { cookies } from "next/headers";
import { APP_PENDING_COOKIE, PENDING_MAX_AGE_S as APP_MAX_AGE_S, sealAppPending, type AppPendingSignIn } from "./app-oauth-pending";
import {
  authorizeUrl,
  callbackUrl,
  discoverSignIn,
  newPkce,
  newState,
  PENDING_COOKIE,
  PENDING_MAX_AGE_S,
  registerClient,
  sealPending,
  type PendingSignIn,
} from "./mcp-oauth";
import { appCallbackUrl, oauthClient, type OAuthApp } from "./oauth-apps";

// Sending a person off to sign in with an app, from a server action: the
// sign-in in progress goes into a sealed cookie and this returns the address
// to redirect to. Used for a new instance (lib/actions/app-oauth.ts,
// lib/actions/mcp-apps.ts) and for signing in again on one that exists
// (lib/actions/sign-in-again.ts).

const cookieOptions = (redirectUri: string, path: string, maxAge: number) =>
  ({ httpOnly: true, secure: redirectUri.startsWith("https:"), sameSite: "lax", path, maxAge }) as const;

// GitHub or Google (lib/oauth-apps.ts). Null when this Zeqqat has no client
// set up with the platform.
export async function startAppSignIn(
  app: OAuthApp,
  p: Omit<AppPendingSignIn, "state" | "verifier" | "appSlug" | "redirectUri" | "at">,
): Promise<string | null> {
  const client = oauthClient(app.provider);
  if (!client) return null;
  const redirectUri = appCallbackUrl();
  const state = newState();
  const pkce = app.pkce ? newPkce() : null;
  (await cookies()).set(
    APP_PENDING_COOKIE,
    sealAppPending({ ...p, state, verifier: pkce?.verifier ?? "", appSlug: app.slug, redirectUri, at: Date.now() }),
    cookieOptions(redirectUri, "/api/app-oauth", APP_MAX_AGE_S),
  );

  const u = new URL(app.authorizeUrl);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", client.clientId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("state", state);
  if (app.scopes.length) u.searchParams.set("scope", app.scopes.join(" "));
  if (pkce) {
    u.searchParams.set("code_challenge", pkce.challenge);
    u.searchParams.set("code_challenge_method", "S256");
  }
  for (const [k, v] of Object.entries(app.authorizeParams)) u.searchParams.set(k, v);
  return u.toString();
}

// An app's own MCP server: finds its sign-in from the link and registers
// Zeqqat there first. Throws McpOAuthError or ImportError with why not.
export async function startMcpSignIn(
  mcpUrl: string,
  p: Omit<PendingSignIn, "state" | "verifier" | "clientId" | "clientSecret" | "tokenEndpoint" | "resource" | "redirectUri" | "at">,
): Promise<string> {
  const server = await discoverSignIn(mcpUrl);
  const redirectUri = callbackUrl();
  const client = await registerClient(server, redirectUri);
  const pkce = newPkce();
  const state = newState();
  (await cookies()).set(
    PENDING_COOKIE,
    sealPending({
      ...p,
      state,
      verifier: pkce.verifier,
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      tokenEndpoint: server.tokenEndpoint,
      resource: server.resource,
      redirectUri,
      at: Date.now(),
    }),
    cookieOptions(redirectUri, "/api/mcp-oauth", PENDING_MAX_AGE_S),
  );
  return authorizeUrl(server, { clientId: client.clientId, redirectUri, challenge: pkce.challenge, state });
}

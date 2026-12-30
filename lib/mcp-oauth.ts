// Sign in to an app's MCP server with OAuth, as MCP clients do (MCP spec
// 2025-06-18, Authorization): find the server's sign-in from its
// protected-resource metadata, register Zeqqat there with dynamic client
// registration, send the person to sign in with PKCE, and keep the tokens,
// refreshing them before they run out. Works the same for an app's cloud
// and for every self-hosted install, since each install is its own sign-in
// server. OpenSEO is the first app that uses it.

import { createHash, randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { instance, integration } from "../db/schema";
import { decryptCredential, encryptCredential, type EncryptedCredential } from "./crypto";
import type { Next } from "./connect-place";
import { checkHost } from "./spec-import";
import { lookAtAccount } from "./oauth-account";
import { oauthClient, type OAuthProvider } from "./oauth-apps";

export class McpOAuthError extends Error {}

// The app no longer accepts this sign-in (it ran out, or the person removed
// Zeqqat's access there): only signing in again helps (lib/sign-in-again.ts).
export class SignInEnded extends McpOAuthError {}

const TIMEOUT_MS = 15_000;

// What Zeqqat keeps for a signed-in instance, encrypted like an API key.
export type OAuthCredential = {
  accessToken: string;
  refreshToken: string | null;
  // Epoch ms, or null when the server didn't say.
  expiresAt: number | null;
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string | null;
  resource: string;
  // Set for an app signed in with GitHub or Google (lib/oauth-apps.ts):
  // its client secret comes from the environment, not from here.
  provider?: OAuthProvider;
  // Which account signed in, when Zeqqat could tell (lib/oauth-account.ts).
  account?: string[];
  // Its name, for an app whose sign-in is for one thing (a YouTube channel).
  accountName?: string;
};

const PREFIX = "zq-oauth:v1:";

export function isOAuthSecret(secret: string) {
  return secret.startsWith(PREFIX);
}

export function encodeOAuthCredential(c: OAuthCredential): string {
  return PREFIX + JSON.stringify(c);
}

export function decodeOAuthCredential(secret: string): OAuthCredential | null {
  if (!isOAuthSecret(secret)) return null;
  try {
    return JSON.parse(secret.slice(PREFIX.length)) as OAuthCredential;
  } catch {
    return null;
  }
}

type Json = Record<string, unknown>;

async function getJson(url: string): Promise<Json | null> {
  await checkHost(new URL(url));
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "Zeqqat", "mcp-protocol-version": "2025-06-18" },
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
  if (!res || !res.ok) return null;
  const body = (await res.json().catch(() => null)) as unknown;
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Json) : null;
}

// RFC 9728/8414 well-known addresses: the path goes after the well-known
// part, then the bare one as a fallback.
function wellKnown(base: string, name: string): string[] {
  const u = new URL(base);
  const path = u.pathname.replace(/\/+$/, "");
  const out = [`${u.origin}/.well-known/${name}${path}`];
  if (path) out.push(`${u.origin}/.well-known/${name}`);
  return out;
}

async function firstJson(urls: string[]): Promise<Json | null> {
  for (const url of urls) {
    const j = await getJson(url);
    if (j) return j;
  }
  return null;
}

// The resource_metadata address a server names in its 401 answer.
async function resourceMetadataFrom401(mcpUrl: string): Promise<string | null> {
  await checkHost(new URL(mcpUrl));
  const res = await fetch(mcpUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "Zeqqat" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "Zeqqat", version: "1" } },
    }),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
  if (!res || res.status !== 401) return null;
  const m = /resource_metadata="([^"]+)"/i.exec(res.headers.get("www-authenticate") ?? "");
  if (!m) return null;
  try {
    return new URL(m[1], mcpUrl).toString();
  } catch {
    return null;
  }
}

export type SignInServer = {
  resource: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint: string | null;
  scopes: string[];
  issuer: string;
};

// Finds where to sign in for an MCP server.
export async function discoverSignIn(mcpUrl: string): Promise<SignInServer> {
  const named = await resourceMetadataFrom401(mcpUrl);
  const prm = await firstJson([...(named ? [named] : []), ...wellKnown(mcpUrl, "oauth-protected-resource")]);
  const resource = typeof prm?.resource === "string" ? prm.resource : mcpUrl;
  const servers = Array.isArray(prm?.authorization_servers) ? (prm!.authorization_servers as unknown[]).filter((s): s is string => typeof s === "string") : [];
  // Older servers (spec 2025-03-26) have no resource metadata: their sign-in
  // is on the MCP server's own origin.
  const issuer = servers[0] ?? new URL(mcpUrl).origin;
  const as = await firstJson([...wellKnown(issuer, "oauth-authorization-server"), ...wellKnown(issuer, "openid-configuration")]);
  if (!as) throw new McpOAuthError(`${new URL(mcpUrl).host} doesn't offer sign-in for apps. Use an API key instead.`);
  const authorizationEndpoint = typeof as.authorization_endpoint === "string" ? as.authorization_endpoint : null;
  const tokenEndpoint = typeof as.token_endpoint === "string" ? as.token_endpoint : null;
  if (!authorizationEndpoint || !tokenEndpoint) throw new McpOAuthError(`${new URL(mcpUrl).host}'s sign-in details are incomplete. Use an API key instead.`);
  const methods = Array.isArray(as.code_challenge_methods_supported) ? (as.code_challenge_methods_supported as unknown[]) : null;
  if (methods && !methods.includes("S256")) throw new McpOAuthError(`${new URL(mcpUrl).host}'s sign-in doesn't support PKCE. Use an API key instead.`);
  for (const u of [authorizationEndpoint, tokenEndpoint]) {
    if (new URL(u).protocol !== "https:" && !isLocal(u)) throw new McpOAuthError("The app's sign-in must use https.");
  }
  const prmScopes = Array.isArray(prm?.scopes_supported) ? (prm!.scopes_supported as unknown[]).filter((s): s is string => typeof s === "string") : [];
  const asScopes = Array.isArray(as.scopes_supported) ? (as.scopes_supported as unknown[]).filter((s): s is string => typeof s === "string") : [];
  // The resource's scopes, plus offline_access when the server offers it,
  // so Zeqqat gets a refresh token and the sign-in lasts.
  const scopes = [...new Set([...prmScopes, ...(asScopes.includes("offline_access") ? ["offline_access"] : [])])];
  return {
    resource,
    authorizationEndpoint,
    tokenEndpoint,
    registrationEndpoint: typeof as.registration_endpoint === "string" ? as.registration_endpoint : null,
    scopes,
    issuer: typeof as.issuer === "string" ? as.issuer : issuer,
  };
}

function isLocal(u: string) {
  const h = new URL(u).hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
}

// Dynamic client registration (RFC 7591): Zeqqat registers itself with this
// sign-in server as a public client.
export async function registerClient(server: SignInServer, redirectUri: string): Promise<{ clientId: string; clientSecret: string | null }> {
  if (!server.registrationEndpoint) {
    throw new McpOAuthError("This app's sign-in doesn't let new apps register themselves. Use an API key instead.");
  }
  await checkHost(new URL(server.registrationEndpoint));
  const res = await fetch(server.registrationEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "Zeqqat" },
    body: JSON.stringify({
      client_name: "Zeqqat",
      client_uri: "https://zeqqat.com",
      // Shown on the app's Allow page. Always zeqqat.com's copy, since a
      // self-hosted install may not be reachable from there.
      logo_uri: "https://zeqqat.com/zeqqat-square-512.png",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      ...(server.scopes.length ? { scope: server.scopes.join(" ") } : {}),
    }),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
  if (!res) throw new McpOAuthError(`Couldn't reach ${new URL(server.registrationEndpoint).host} to register Zeqqat.`);
  const body = (await res.json().catch(() => null)) as Json | null;
  if (!res.ok || typeof body?.client_id !== "string") {
    const why = typeof body?.error_description === "string" ? `: ${body.error_description}` : "";
    throw new McpOAuthError(`The app refused to register Zeqqat (${res.status})${why}.`);
  }
  return { clientId: body.client_id, clientSecret: typeof body.client_secret === "string" ? body.client_secret : null };
}

const b64url = (b: Buffer) => b.toString("base64url");

export function newPkce() {
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function newState() {
  return b64url(randomBytes(24));
}

export function authorizeUrl(
  server: SignInServer,
  p: { clientId: string; redirectUri: string; challenge: string; state: string },
): string {
  const u = new URL(server.authorizationEndpoint);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", p.clientId);
  u.searchParams.set("redirect_uri", p.redirectUri);
  u.searchParams.set("code_challenge", p.challenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("state", p.state);
  u.searchParams.set("resource", server.resource);
  if (server.scopes.length) u.searchParams.set("scope", server.scopes.join(" "));
  return u.toString();
}

type TokenAnswer = { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; error?: unknown; error_description?: unknown };

async function tokenRequest(tokenEndpoint: string, params: Record<string, string>, clientSecret: string | null): Promise<TokenAnswer & { status: number }> {
  await checkHost(new URL(tokenEndpoint));
  // Empty values (no PKCE verifier, no resource) are left out.
  const body = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== ""));
  if (clientSecret) body.set("client_secret", clientSecret);
  const res = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", "user-agent": "Zeqqat" },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
  if (!res) throw new McpOAuthError(`Couldn't reach ${new URL(tokenEndpoint).host} to finish signing in.`);
  const json = ((await res.json().catch(() => null)) ?? {}) as TokenAnswer;
  return { ...json, status: res.status };
}

function toCredential(t: TokenAnswer, base: Omit<OAuthCredential, "accessToken" | "refreshToken" | "expiresAt">, previousRefresh: string | null): OAuthCredential {
  if (typeof t.access_token !== "string" || !t.access_token) throw new McpOAuthError("The app's sign-in sent no access token.");
  const expiresIn = typeof t.expires_in === "number" ? t.expires_in : Number(t.expires_in);
  return {
    ...base,
    accessToken: t.access_token,
    // A server may keep the same refresh token and not send it again.
    refreshToken: typeof t.refresh_token === "string" ? t.refresh_token : previousRefresh,
    expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? Date.now() + expiresIn * 1000 : null,
  };
}

export async function exchangeCode(p: {
  tokenEndpoint: string;
  code: string;
  redirectUri: string;
  verifier: string;
  clientId: string;
  clientSecret: string | null;
  resource: string;
}): Promise<OAuthCredential> {
  const t = await tokenRequest(
    p.tokenEndpoint,
    { grant_type: "authorization_code", code: p.code, redirect_uri: p.redirectUri, code_verifier: p.verifier, client_id: p.clientId, resource: p.resource },
    p.clientSecret,
  );
  // GitHub answers a bad code with 200 and an error.
  if (t.status >= 400 || typeof t.error === "string") {
    const why = typeof t.error_description === "string" ? t.error_description : typeof t.error === "string" ? t.error : `HTTP ${t.status}`;
    throw new McpOAuthError(`Signing in didn't finish: ${why}.`);
  }
  return toCredential(t, { tokenEndpoint: p.tokenEndpoint, clientId: p.clientId, clientSecret: p.clientSecret, resource: p.resource }, null);
}

// Trades the code of a GitHub or Google sign-in (lib/oauth-apps.ts). The
// saved credential keeps no client secret.
export async function exchangeAppCode(p: {
  provider: OAuthProvider;
  tokenEndpoint: string;
  code: string;
  redirectUri: string;
  verifier: string;
}): Promise<OAuthCredential> {
  const client = oauthClient(p.provider);
  if (!client) throw new McpOAuthError("Signing in with this app isn't set up on this Zeqqat.");
  const c = await exchangeCode({ ...p, clientId: client.clientId, clientSecret: client.clientSecret, resource: "" });
  return { ...c, clientSecret: null, provider: p.provider };
}

export async function refreshCredential(c: OAuthCredential): Promise<OAuthCredential> {
  if (!c.refreshToken) throw new SignInEnded("The sign-in ran out.");
  const secret = c.provider ? (oauthClient(c.provider)?.clientSecret ?? null) : c.clientSecret;
  const t = await tokenRequest(
    c.tokenEndpoint,
    { grant_type: "refresh_token", refresh_token: c.refreshToken, client_id: c.clientId, resource: c.resource },
    secret,
  );
  // The app is busy or down: the sign-in itself may be fine.
  if (t.status >= 500 || t.status === 429) {
    throw new McpOAuthError(`${new URL(c.tokenEndpoint).host} couldn't renew the sign-in just now (HTTP ${t.status}). Try again in a minute.`);
  }
  if (t.status >= 400 || typeof t.error === "string") throw new SignInEnded("The sign-in ran out or was revoked.");
  return toCredential(
    t,
    {
      tokenEndpoint: c.tokenEndpoint,
      clientId: c.clientId,
      clientSecret: c.clientSecret,
      resource: c.resource,
      ...(c.provider ? { provider: c.provider } : {}),
      ...(c.account ? { account: c.account } : {}),
      ...(c.accountName ? { accountName: c.accountName } : {}),
    },
    c.refreshToken,
  );
}

// One refresh at a time per instance: servers that rotate refresh tokens
// would refuse the second of two refreshes sent together.
const refreshing = new Map<string, Promise<string>>();

const fresh = (c: OAuthCredential) => c.expiresAt === null || c.expiresAt - 60_000 > Date.now();

// This instance, only while it still holds the credential that was read
// (every encryption has its own iv): someone may sign in again while a
// refresh of the old sign-in is on its way, and the new one must win.
const stillHolds = (id: string, read: EncryptedCredential) => and(eq(instance.id, id), sql`${instance.credential}->>'iv' = ${read.iv}`);

// A token to use instead of `used`, which ran out or was refused: the one
// someone else already saved, or a refreshed one. When the app won't renew
// the sign-in, the instance is marked signed out and this throws SignInEnded.
async function renew(id: string, used: string): Promise<string> {
  const running = refreshing.get(id);
  if (running) return running;
  const job = (async () => {
    const [row] = await db
      .select({ credential: instance.credential, appSlug: integration.slug })
      .from(instance)
      .innerJoin(integration, eq(integration.id, instance.integrationId))
      .where(eq(instance.id, id));
    if (!row) throw new McpOAuthError("This instance was removed.");
    const secret = decryptCredential(row.credential);
    const latest = decodeOAuthCredential(secret);
    if (!latest) return secret; // a key replaced the sign-in
    if (latest.accessToken !== used && fresh(latest)) return latest.accessToken;
    let next: OAuthCredential;
    try {
      next = await refreshCredential(latest);
    } catch (err) {
      if (err instanceof SignInEnded) {
        await db.update(instance).set({ lastValidatedAt: new Date(), lastStatus: SIGNED_OUT }).where(stillHolds(id, row.credential));
      }
      throw err;
    }
    if (next.provider && !next.account) {
      const look = await lookAtAccount(row.appSlug, next.accessToken);
      if (look.status === "ok") {
        next.account = look.ids;
        next.accountName = look.name;
      }
    }
    const saved = await db
      .update(instance)
      .set({ credential: encryptCredential(encodeOAuthCredential(next)), lastValidatedAt: new Date(), lastStatus: "ok" })
      .where(stillHolds(id, row.credential))
      .returning({ id: instance.id });
    if (saved.length) return next.accessToken;
    const [now] = await db.select({ credential: instance.credential }).from(instance).where(eq(instance.id, id));
    const current = now ? decryptCredential(now.credential) : "";
    return decodeOAuthCredential(current)?.accessToken ?? current;
  })().finally(() => refreshing.delete(id));
  refreshing.set(id, job);
  return job;
}

// instance.last_status of a signed-in instance whose sign-in the app no
// longer accepts, until someone signs in again.
export const SIGNED_OUT = "signed_out";

// The value to send as the Bearer token for an instance. For a signed-in
// instance it's the access token, refreshed (and saved) when it is about to
// run out; anything else is an API key, sent as it is.
export async function instanceSecret(inst: { id: string; credential: EncryptedCredential }): Promise<string> {
  const secret = decryptCredential(inst.credential);
  const c = decodeOAuthCredential(secret);
  if (!c) return secret;
  return fresh(c) ? c.accessToken : renew(inst.id, c.accessToken);
}

// An app answered 401 to a signed-in instance's token, before the token was
// due to run out: the person may have removed Zeqqat's access there, or the
// app ended the token early. Renewing it tells which.
export async function signInRefused(id: string, used: string): Promise<"ended" | "renewed" | "unknown"> {
  try {
    return (await renew(id, used)) === used ? "unknown" : "renewed";
  } catch (err) {
    return err instanceof SignInEnded ? "ended" : "unknown";
  }
}

// The sign-in in progress, kept in an encrypted cookie between leaving for
// the app's sign-in page and coming back.
export type PendingSignIn = {
  state: string;
  verifier: string;
  userId: string;
  organizationId: string;
  workspaceId: string | null;
  // The form it started from (lib/connect-place.ts); older cookies lack it.
  next?: Next;
  alias: string;
  mcpUrl: string;
  name: string;
  integrationId: string;
  preset: string;
  // Whose catalog a new app goes into ("zeqqat" or "account"); older cookies lack it.
  catalog?: string;
  // The app's short name, to find its form again if something goes wrong.
  appSlug: string;
  // Set when signing in again on this instance (lib/sign-in-again.ts).
  instanceId?: string;
  clientId: string;
  clientSecret: string | null;
  tokenEndpoint: string;
  resource: string;
  redirectUri: string;
  at: number;
};

export const PENDING_COOKIE = "zq_mcp_signin";
export const PENDING_MAX_AGE_S = 15 * 60;

export function sealPending(p: PendingSignIn): string {
  return Buffer.from(JSON.stringify(encryptCredential(JSON.stringify(p)))).toString("base64url");
}

export function openPending(raw: string | undefined): PendingSignIn | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(decryptCredential(JSON.parse(Buffer.from(raw, "base64url").toString()))) as PendingSignIn;
    if (Date.now() - p.at > PENDING_MAX_AGE_S * 1000) return null;
    return p;
  } catch {
    return null;
  }
}

export function callbackUrl(): string {
  const base = (process.env.ZEQQAT_PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/api/mcp-oauth/callback`;
}

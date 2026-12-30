// Official apps connected by signing in with the platform that runs them
// (GitHub, Google, OpenRouter), not by pasting a key. Zeqqat is the OAuth client: the
// operator registers it once with the platform and sets its client ID and
// secret in the environment (content/docs/self-host.md). The person connecting
// only clicks "Sign in with ..." and approves.
//
// This is apart from signing in to Zeqqat itself (lib/auth-providers.ts):
// that sign-in only says who you are. This one gives Zeqqat a token to call
// the app's API for you, with the access you approve on the platform's page.
//
// OpenRouter needs no client: anyone may send a person there, and the
// sign-in hands back an ordinary API key on that person's own account
// (`givesKey`), so what runs is paid with their credits, never Zeqqat's. It
// is saved exactly like a pasted key.
//
// The others' token is kept like any signed-in instance (lib/mcp-oauth.ts), with
// `provider` set so the client secret is read from the environment when it
// is refreshed, never stored with the token.

// YouTube is Google too, with a client of its own: Google has to approve its
// access before just anyone may use it, and until then the client of the
// other Google apps must not ask for it. Without that client there is no
// YouTube app at all (lib/official-catalog.ts).
export type OAuthProvider = "github" | "google" | "youtube" | "openrouter";

export type OAuthApp = {
  slug: string;
  provider: OAuthProvider;
  // The button says "Sign in with <label>".
  label: string;
  // Where the app's tools are sent (the instance's address).
  baseUrl: string;
  // Other hosts this app's own tools may reach, as full origins. Google
  // Analytics' account and property tools live on its Admin API host.
  extraOrigins: string[];
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  // Added to the sign-in link as is.
  authorizeParams: Record<string, string>;
  pkce: boolean;
  // The code is traded for an API key at tokenUrl, not for a token.
  givesKey?: boolean;
};

const GOOGLE_AUTH = {
  provider: "google" as const,
  label: "Google",
  authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
  // A refresh token, every time (Google sends one only with consent).
  authorizeParams: { access_type: "offline", prompt: "consent" },
  pkce: true,
};

export const OAUTH_APPS: Record<string, OAuthApp> = {
  github: {
    slug: "github",
    provider: "github",
    label: "GitHub",
    baseUrl: "https://api.github.com",
    extraOrigins: [],
    authorizeUrl: "https://github.com/login/oauth/authorize",
    tokenUrl: "https://github.com/login/oauth/access_token",
    // A GitHub App asks for no scopes: what it may do is set on the app
    // (its permissions) and where (the repositories it is installed on).
    scopes: [],
    authorizeParams: {},
    // GitHub Apps are confidential clients; the secret proves it's Zeqqat.
    pkce: false,
  },
  google_analytics: {
    slug: "google_analytics",
    ...GOOGLE_AUTH,
    baseUrl: "https://analyticsdata.googleapis.com",
    extraOrigins: ["https://analyticsadmin.googleapis.com"],
    scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
  },
  search_console: {
    slug: "search_console",
    ...GOOGLE_AUTH,
    baseUrl: "https://searchconsole.googleapis.com",
    extraOrigins: [],
    // Full Search Console access so agents can submit sitemaps; reports
    // and URL inspection only need read.
    scopes: ["https://www.googleapis.com/auth/webmasters"],
  },
  youtube: {
    slug: "youtube",
    ...GOOGLE_AUTH,
    provider: "youtube",
    baseUrl: "https://youtube.googleapis.com",
    extraOrigins: [],
    // Google asks which channel every time: one account can have several,
    // and each gets an instance of its own.
    authorizeParams: { ...GOOGLE_AUTH.authorizeParams, prompt: "select_account consent" },
    // One permission for all of it: reading the channel, uploading, changing
    // and deleting videos. Google has none that changes but can't delete;
    // delete stays off in Zeqqat until someone allows it.
    scopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
  },
  openrouter: {
    slug: "openrouter",
    provider: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai",
    extraOrigins: [],
    authorizeUrl: "https://openrouter.ai/auth",
    tokenUrl: "https://openrouter.ai/api/v1/auth/keys",
    scopes: [],
    authorizeParams: { key_label: "Zeqqat" },
    pkce: true,
    givesKey: true,
  },
};

const env = (name: string) => process.env[name]?.trim() || undefined;

// The client Zeqqat signs in as. Google falls back to the client Zeqqat's
// own "Sign in with Google" uses, so one Google Cloud client can do both.
export function oauthClient(provider: OAuthProvider): { clientId: string; clientSecret: string } | null {
  if (provider === "openrouter") return { clientId: "", clientSecret: "" };
  if (provider === "youtube") {
    // Google Analytics and Search Console's client, once its project has the
    // YouTube Data API and permission too: no second secret to keep.
    if (env("ZEQQAT_YOUTUBE_USE_GOOGLE_APPS") === "1") return oauthClient("google");
    const clientId = env("ZEQQAT_YOUTUBE_CLIENT_ID");
    const clientSecret = env("ZEQQAT_YOUTUBE_CLIENT_SECRET");
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  }
  const id =
    provider === "github" ? env("ZEQQAT_GITHUB_APP_CLIENT_ID") : (env("ZEQQAT_GOOGLE_APPS_CLIENT_ID") ?? env("GOOGLE_CLIENT_ID"));
  const secret =
    provider === "github"
      ? env("ZEQQAT_GITHUB_APP_CLIENT_SECRET")
      : env("ZEQQAT_GOOGLE_APPS_CLIENT_ID")
        ? env("ZEQQAT_GOOGLE_APPS_CLIENT_SECRET")
        : env("GOOGLE_CLIENT_SECRET");
  return id && secret ? { clientId: id, clientSecret: secret } : null;
}

// Is there a YouTube app on this Zeqqat?
export const YOUTUBE_SLUG = "youtube";
export const youtubeOn = () => oauthClient("youtube") !== null;

// Whom it is offered to. Until Google has approved the permission, everyone
// who signs in sees a warning and counts towards a limit of 100 people, so a
// public Zeqqat names the accounts that may. Without a list: everyone.
export function youtubeFor(account: string): boolean {
  if (!youtubeOn()) return false;
  const only = env("ZEQQAT_YOUTUBE_ACCOUNTS");
  return !only || only.split(",").some((a) => a.trim().toLowerCase() === account.toLowerCase());
}

// What YouTube asks an app to put where people connect their channel
// (developers.google.com/youtube/terms/developer-policies, III.A).
export const YOUTUBE_RULES = {
  terms: "https://www.youtube.com/t/terms",
  guidelines: "https://www.youtube.com/t/community_guidelines",
  privacy: "https://policies.google.com/privacy",
};

// Where people pick which repositories the GitHub App may reach.
export function githubInstallUrl(): string | null {
  const slug = env("ZEQQAT_GITHUB_APP_SLUG");
  return slug && /^[a-z0-9-]+$/i.test(slug) ? `https://github.com/apps/${slug}/installations/new` : null;
}

export function oauthAppFor(orgSlug: string, integrationSlug: string, official: boolean): OAuthApp | undefined {
  return official && orgSlug === "zeqqat" ? OAUTH_APPS[integrationSlug] : undefined;
}

// May a tool of this official app send to `url`, beyond the instance's own
// host? Only the hosts listed above, and only for the @zeqqat copy.
export function allowedExtraOrigin(orgSlug: string, integrationSlug: string, url: URL): boolean {
  if (orgSlug !== "zeqqat") return false;
  return (OAUTH_APPS[integrationSlug]?.extraOrigins ?? []).includes(url.origin);
}

// Where the person is sent to sign in. OpenRouter has names of its own for
// the address it sends them back to, and asks for nothing else.
export function signInLink(app: OAuthApp, p: { clientId: string; redirectUri: string; state: string; challenge: string | null }): string {
  const u = new URL(app.authorizeUrl);
  if (app.givesKey) {
    u.searchParams.set("callback_url", p.redirectUri);
  } else {
    u.searchParams.set("response_type", "code");
    u.searchParams.set("client_id", p.clientId);
    u.searchParams.set("redirect_uri", p.redirectUri);
    if (app.scopes.length) u.searchParams.set("scope", app.scopes.join(" "));
  }
  u.searchParams.set("state", p.state);
  if (p.challenge) {
    u.searchParams.set("code_challenge", p.challenge);
    u.searchParams.set("code_challenge_method", "S256");
  }
  for (const [k, v] of Object.entries(app.authorizeParams)) u.searchParams.set(k, v);
  return u.toString();
}

// Trades the code of a `givesKey` app for the key. Throws with the status
// only: the answer could hold the key.
export async function exchangeForKey(app: OAuthApp, p: { code: string; verifier: string }): Promise<string> {
  const res = await fetch(app.tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "Zeqqat" },
    body: JSON.stringify({ code: p.code, code_verifier: p.verifier, code_challenge_method: "S256" }),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { key } = (await res.json()) as { key?: unknown };
  if (typeof key !== "string" || !key.trim()) throw new Error("no key in the answer");
  return key.trim();
}

export function appCallbackUrl(): string {
  const base = (process.env.ZEQQAT_PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/api/app-oauth/callback`;
}

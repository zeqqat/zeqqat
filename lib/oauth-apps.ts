// Official apps connected by signing in with the platform that runs them
// (GitHub, Google), not by pasting a key. Zeqqat is the OAuth client: the
// operator registers it once with the platform and sets its client ID and
// secret in the environment (content/docs/self-host.md). The person connecting
// only clicks "Sign in with ..." and approves.
//
// This is apart from signing in to Zeqqat itself (lib/auth-providers.ts):
// that sign-in only says who you are. This one gives Zeqqat a token to call
// the app's API for you, with the access you approve on the platform's page.
//
// The token is kept like any signed-in instance (lib/mcp-oauth.ts), with
// `provider` set so the client secret is read from the environment when it
// is refreshed, never stored with the token.

export type OAuthProvider = "github" | "google";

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
};

const env = (name: string) => process.env[name]?.trim() || undefined;

// The client Zeqqat signs in as. Google falls back to the client Zeqqat's
// own "Sign in with Google" uses, so one Google Cloud client can do both.
export function oauthClient(provider: OAuthProvider): { clientId: string; clientSecret: string } | null {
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

export function appCallbackUrl(): string {
  const base = (process.env.ZEQQAT_PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/api/app-oauth/callback`;
}

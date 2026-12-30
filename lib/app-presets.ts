// What the "Add an app" forms say for apps Zeqqat knows, so connecting one
// is: paste its address and a key. Keyed by the integration's slug.

export type ConnectHints = {
  urlLabel: string;
  urlPlaceholder: string;
  urlHelp: string;
  keyLabel: string;
  keyPlaceholder: string;
  keyHelp: string;
  // The line under the app's name in the list.
  row: string;
  // Checked with the key before saving (GET, relative to the address).
  checkPath?: string;
  // The app's MCP server takes a sign-in (OAuth), so the form offers it
  // before the key (lib/mcp-oauth.ts).
  signIn?: boolean;
  // The API has one address for everyone (GitHub's), so the form asks for
  // no URL and saves this one.
  fixedUrl?: string;
  // Nothing to paste: said in place of the fields (Zeqqat Studio, paid from
  // the account's balance).
  nothingToPaste?: string;
};

export const CONNECT_HINTS: Record<string, ConnectHints> = {
  umami: {
    urlLabel: "Umami address",
    urlPlaceholder: "https://analytics.example.com",
    urlHelp: "The address you open your Umami at, without /api. Self-hosted Umami.",
    keyLabel: "API key",
    keyPlaceholder: "umami_...",
    keyHelp: "In Umami: Settings, API keys, Create key. Sent as a Bearer token. Encrypted, never shown again.",
    row: "Its address and an API key",
    checkPath: "/api/me",
  },
  openseo: {
    urlLabel: "OpenSEO MCP link",
    urlPlaceholder: "https://app.openseo.so/mcp",
    urlHelp: "On OpenSEO's cloud it's https://app.openseo.so/mcp. On your own install, its address; Zeqqat adds /mcp.",
    keyLabel: "API key",
    keyPlaceholder: "oseo_...",
    keyHelp: "In OpenSEO: Settings, API keys. Encrypted, never shown again. Some OpenSEO tools spend its credits.",
    row: "Sign in, or its MCP link and an API key",
    signIn: true,
  },
  posthog: {
    urlLabel: "PostHog MCP link",
    urlPlaceholder: "https://mcp.posthog.com/mcp",
    urlHelp: "PostHog's own MCP link, filled in for you. It works for US and EU accounts.",
    keyLabel: "Personal API key",
    keyPlaceholder: "phx_...",
    keyHelp: "In PostHog: Settings, Personal API keys, Create key, with the MCP server preset. Encrypted, never shown again.",
    row: "Sign in, or a personal API key",
    signIn: true,
  },
  monid: {
    urlLabel: "Monid MCP link",
    urlPlaceholder: "https://mcp.monid.ai/v1",
    urlHelp: "The same for everyone, filled in for you.",
    keyLabel: "API key",
    keyPlaceholder: "Paste a Monid API key",
    keyHelp: "Only if you'd rather not sign in: an API key from your Monid dashboard. What runs is paid from your Monid wallet. Encrypted, never shown again.",
    row: "Sign in with Monid, or an API key",
    signIn: true,
    fixedUrl: "https://mcp.monid.ai/v1",
  },
  treg: {
    urlLabel: "Treg MCP link",
    urlPlaceholder: "https://treg.to/mcp/",
    urlHelp: "The same for everyone, filled in for you.",
    keyLabel: "API key",
    keyPlaceholder: "Paste a Treg API key",
    keyHelp: "Only if you'd rather not sign in: an API key of your Treg team. What runs is paid from that team's Treg balance. Encrypted, never shown again.",
    row: "Sign in with Treg, or an API key",
    signIn: true,
    fixedUrl: "https://treg.to/mcp/",
  },
  coolify: {
    urlLabel: "Coolify address",
    urlPlaceholder: "https://coolify.example.com",
    urlHelp: "The address you open your Coolify at, without /api/v1. Self-hosted or Coolify Cloud (https://app.coolify.io).",
    keyLabel: "API token",
    keyPlaceholder: "Paste a Coolify API token",
    keyHelp: "In Coolify: Keys & Tokens, API Tokens. If API access is turned off, click Enable API access and set it to Enabled. Then click New token. Give it the permissions you want agents to have (logs need Read sensitive data). Sent as a Bearer token. Encrypted, never shown again.",
    row: "Its address and an API token",
    checkPath: "/api/v1/version",
  },
  openship: {
    urlLabel: "Openship address",
    urlPlaceholder: "https://openship.example.com",
    urlHelp: "The address you open your own Openship at. On Openship Cloud it's https://api.openship.io.",
    keyLabel: "Access token",
    keyPlaceholder: "opsh_pat_...",
    keyHelp: "In Openship: Settings, API tokens. A token can be read only, or limited to the projects you pick. Encrypted, never shown again.",
    row: "Sign in, or its address and an access token",
    signIn: true,
  },
  github: {
    urlLabel: "GitHub API address",
    urlPlaceholder: "https://api.github.com",
    urlHelp: "Only for a token: GitHub's API address.",
    keyLabel: "Personal access token",
    keyPlaceholder: "github_pat_...",
    keyHelp: "Only if you'd rather not sign in: a fine-grained token from GitHub, Settings, Developer settings. Encrypted, never shown again.",
    row: "Sign in with GitHub, then pick repositories",
    checkPath: "/user",
    fixedUrl: "https://api.github.com",
  },
  zeqqat_studio: {
    urlLabel: "",
    urlPlaceholder: "",
    urlHelp: "",
    keyLabel: "",
    keyPlaceholder: "",
    keyHelp: "",
    row: "Videos, images and voiceovers, paid from your Zeqqat balance",
    nothingToPaste: "No key and no other account: what you make is paid from your Zeqqat balance, and it stops when the balance runs out.",
  },
  vercel_ai_gateway: {
    urlLabel: "Vercel AI Gateway address",
    urlPlaceholder: "https://ai-gateway.vercel.sh",
    urlHelp: "The same for everyone, filled in for you.",
    keyLabel: "API key",
    keyPlaceholder: "vck_...",
    keyHelp: "In Vercel: AI Gateway, API Keys, Create key. Turn on the budget there: videos, images and voices cost money, and Vercel refuses calls once the key has spent it. Sent as a Bearer token. Encrypted, never shown again.",
    row: "An API key from your Vercel account",
    checkPath: "/v1/credits",
    fixedUrl: "https://ai-gateway.vercel.sh",
  },
  openrouter: {
    urlLabel: "OpenRouter address",
    urlPlaceholder: "https://openrouter.ai",
    urlHelp: "The same for everyone, filled in for you.",
    keyLabel: "API key",
    keyPlaceholder: "sk-or-v1-...",
    keyHelp: "Only if you'd rather not sign in. In OpenRouter: API Keys, Create. Give the key a credit limit there: videos, images and voices cost money, and that limit is the most this app can ever spend. Sent as a Bearer token. Encrypted, never shown again.",
    row: "Sign in with OpenRouter, or an API key",
    checkPath: "/api/v1/key",
    fixedUrl: "https://openrouter.ai",
  },
  google_analytics: {
    urlLabel: "",
    urlPlaceholder: "",
    urlHelp: "",
    keyLabel: "",
    keyPlaceholder: "",
    keyHelp: "",
    row: "Sign in with Google",
  },
  search_console: {
    urlLabel: "",
    urlPlaceholder: "",
    urlHelp: "",
    keyLabel: "",
    keyPlaceholder: "",
    keyHelp: "",
    row: "Sign in with Google",
  },
  youtube: {
    urlLabel: "",
    urlPlaceholder: "",
    urlHelp: "",
    keyLabel: "",
    keyPlaceholder: "",
    keyHelp: "",
    row: "Sign in with Google, then pick a channel",
  },
};

// The line under an app's name on the Apps page: what the app does, in a
// few words. Apps not listed show nothing there.
export const APP_ABOUT: Record<string, string> = {
  dokploy: "Self-hosted deploy platform",
  umami: "Self-hosted web analytics",
  openseo: "SEO research, on its cloud or your own install",
  posthog: "Product analytics, flags and experiments",
  coolify: "Self-hosted deploy platform",
  openship: "Deploy platform, self-hosted or on its cloud",
  monid: "Social posts, web scraping, people and company data, paid per call",
  treg: "SEO data, web and social search, company data and AI media, paid per call",
  github: "Repositories, issues, pull requests and Actions",
  google_analytics: "Traffic and conversion reports",
  search_console: "Google search clicks, queries and indexing",
  vercel_ai_gateway: "Make videos, images, voices and music",
  openrouter: "Video, voice, image and text models with one key",
  zeqqat_studio: "Make videos, images and voiceovers, paid from your Zeqqat balance",
  youtube: "Upload videos, change them and read their numbers",
};

// What the app lists can be filtered by (components/AppFind.tsx), in the
// order the filter shows them. Kept to a few broad ones: an app can have
// more than one, and an app not listed in APP_TAGS is found by search only.
export const TAGS = ["DevOps", "Social", "SEO", "Analytics", "AI media", "Data"] as const;
export type AppTag = (typeof TAGS)[number];
export const APP_TAGS: Record<string, AppTag[]> = {
  dokploy: ["DevOps"],
  coolify: ["DevOps"],
  openship: ["DevOps"],
  github: ["DevOps"],
  youtube: ["Social"],
  monid: ["Social", "Data"],
  treg: ["Social", "SEO", "AI media", "Data"],
  openseo: ["SEO"],
  search_console: ["SEO", "Analytics"],
  google_analytics: ["Analytics"],
  umami: ["Analytics"],
  posthog: ["Analytics"],
  openrouter: ["AI media"],
  vercel_ai_gateway: ["AI media"],
  zeqqat_studio: ["AI media"],
};

// Apps reached through their MCP server (lib/mcp-proxy.ts) that the list
// offers before anyone has added them. Adding one lists its tools into the
// account's own catalog as @<account>/<slug>.
// `url` fills the form for a hosted app everyone reaches at one link.
// `kinds` corrects what a tool counts as where the app's own hint is too
// strict: OpenSEO marks every save as destructive because saving over a
// report or a tag replaces it, which is what "edit" means here. Left as
// delete on purpose: tools that also remove things (update_project_context,
// update_ai_research_keywords), share something publicly
// (set_report_sharing), start paid checks (save_project_website_setup) or
// swap a connected Google account (set_search_console_site,
// set_google_analytics_property).
export type McpPreset = { slug: string; name: string; logo: string; docsUrl: string; mcpPath: string; url?: string; kinds?: Record<string, "read" | "create" | "edit"> };

export const MCP_PRESETS: McpPreset[] = [
  { slug: "openseo", name: "OpenSEO", logo: "/logos/openseo.png", docsUrl: "https://github.com/every-app/open-seo", mcpPath: "/mcp", kinds: { save_keywords: "edit", save_report: "edit", save_report_template: "edit" } },
  {
    slug: "posthog",
    name: "PostHog",
    logo: "/logos/posthog.svg",
    docsUrl: "https://posthog.com/docs/model-context-protocol",
    mcpPath: "/mcp",
    url: "https://mcp.posthog.com/mcp",
  },
];

export const GENERIC_MCP_HINTS: ConnectHints = {
  urlLabel: "MCP link",
  urlPlaceholder: "https://app.example.com/mcp",
  urlHelp: "The app's MCP server link (Streamable HTTP).",
  keyLabel: "API key or token",
  keyPlaceholder: "Paste an API key or token",
  keyHelp: "Sent as a Bearer token. Encrypted, never shown again. Leave it empty for a server that needs no key.",
  row: "From its MCP link",
};

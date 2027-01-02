// The blog's hubs (/i/blog/<hub>) and which hub each post sits in. A post's
// hub is part of its address (/i/blog/<hub>/<slug>), so it is decided once:
// moving a post later means another redirect. The old /blog/<slug> address
// redirects to the new one (next.config.ts), and a unit test fails while a
// post has no hub.

export type Hub = { slug: string; title: string; description: string; intro: string; pillar?: { href: string; label: string } };

export const HUBS: Hub[] = [
  {
    slug: "mcp-gateways",
    title: "MCP gateways",
    description: "What an MCP gateway is, how Zeqqat compares with Zapier MCP, Composio, Docker and other gateways, and which one fits your setup.",
    intro:
      "Start here if you are deciding how to connect an AI agent to your tools. An MCP server gives an agent one app. An MCP gateway sits in front, so you sign in once, keep your keys in one place and see what every agent did. These posts explain the difference, set one app up both ways and show how to run an MCP server on your own VPS.",
    pillar: { href: "/i/mcp-gateway", label: "One connection from your AI to your apps, with Zeqqat" },
  },
  {
    slug: "mcp-security",
    title: "MCP security",
    description: "Keys, secrets, sign-in and what an AI agent should and shouldn't be allowed to do on your servers.",
    intro:
      "An agent with an API key can do whatever the key can do, and it reads whatever the app sends back. These posts cover what that means in practice: what one API key opens, how authentication differs from authorization, the real MCP risks and what happened when I let Claude read an app's full config with secrets hidden.",
    pillar: { href: "/i/mcp-gateway", label: "See how Zeqqat keeps keys away from your AI" },
  },
  {
    slug: "dokploy",
    title: "Dokploy",
    description: "Checks, fixes and how-tos for running apps on Dokploy, most of them things you can ask your AI to do.",
    intro:
      "Most of these started as a question I asked about my own Dokploy server: are the backups working, which apps can I roll back, what is filling the disk. Each post shows how to check it yourself, what I found and how to fix it, by hand or by asking your AI.",
    pillar: { href: "/i/mcp-servers/dokploy", label: "Connect your AI to Dokploy" },
  },
  {
    slug: "ask-your-ai",
    title: "Ask your AI",
    description: "Real questions I asked Claude about my own GitHub, Google Analytics and Search Console: what it found and what it couldn't do.",
    intro:
      "Each of these started as one question I asked Claude about my own apps, connected through Zeqqat: why CI failed, what my weekly traffic really looks like, which pages Google has indexed. Each post shows what it ran, what it found and how to check the same thing yourself.",
    pillar: { href: "/i/mcp-gateway", label: "One connection from your AI to your apps, with Zeqqat" },
  },
  {
    slug: "self-hosting",
    title: "Self-hosting",
    description: "Running real apps on your own server: n8n, Supabase, Ghost, Nextcloud, OpenClaw and more.",
    intro:
      "Step by step guides for running well known apps on your own VPS with Dokploy: the template to use, the domain and HTTPS, the defaults worth changing and how to back the data up.",
  },
  {
    slug: "alternatives",
    title: "Alternatives and comparisons",
    description: "Leaving Vercel, Heroku, Railway or Netlify, how the self-hosted platforms compare, and open source alternatives to Google Analytics, Semrush and Ahrefs.",
    intro:
      "If you are leaving a hosted platform or tool, or choosing a self-hosted one, these compare the options: deploy platforms, analytics like Umami against Google Analytics and Plausible, and SEO tools like OpenSEO against Semrush and Ahrefs.",
  },
];

export const POST_HUB: Record<string, string> = {
  "what-is-mcp": "mcp-gateways",
  "what-is-an-mcp-gateway": "mcp-gateways",
  "dokploy-mcp": "mcp-gateways",
  "coolify-mcp": "mcp-gateways",
  "openship-mcp": "mcp-gateways",
  "github-mcp": "mcp-gateways",
  "github-actions-failed-ask-claude": "ask-your-ai",
  "ga4-weekly-report-ask-claude": "ask-your-ai",
  "search-console-pages-not-indexed-ask-claude": "ask-your-ai",
  "google-analytics-mcp": "mcp-gateways",
  "search-console-mcp": "mcp-gateways",
  "dokploy-mcp-directly-vs-gateway": "mcp-gateways",
  "how-to-host-an-mcp-server-on-a-vps": "mcp-gateways",
  "how-to-get-ai-agents-to-find-your-product": "mcp-gateways",
  "self-hosted-claude": "mcp-gateways",
  "best-mcp-gateways": "mcp-gateways",
  "zapier-mcp-vs-zeqqat": "mcp-gateways",
  "composio-alternatives": "mcp-gateways",
  "docker-mcp-gateway-vs-zeqqat": "mcp-gateways",
  "smithery-alternative": "mcp-gateways",
  "arcade-vs-zeqqat": "mcp-gateways",
  "mintmcp-vs-zeqqat": "mcp-gateways",
  "agentgateway-vs-zeqqat": "mcp-gateways",
  "metamcp-vs-zeqqat": "mcp-gateways",
  "contextforge-vs-zeqqat": "mcp-gateways",

  "mcp-security": "mcp-security",
  "what-can-your-ai-access": "mcp-security",
  "mcp-authentication-vs-authorization": "mcp-security",
  "ai-agent-dokploy-api-key": "mcp-security",
  "claude-dokploy-secrets": "mcp-security",

  "dokploy-behind-cloudflare": "dokploy",
  "dokploy-container-logs-disappear": "dokploy",
  "dokploy-database-backups-check": "dokploy",
  "dokploy-deploy-failed-ask-claude": "dokploy",
  "dokploy-disk-space-check": "dokploy",
  "dokploy-domains-check": "dokploy",
  "dokploy-health-checks-check": "dokploy",
  "dokploy-memory-limits-check": "dokploy",
  "dokploy-pin-php-version": "dokploy",
  "dokploy-preview-deployments-database": "dokploy",
  "dokploy-rollback-check": "dokploy",

  "deploy-docker-compose-file-on-a-vps": "self-hosting",
  "how-to-host-openclaw-on-a-vps": "self-hosting",
  "self-host-ghost-on-a-vps": "self-hosting",
  "self-host-n8n-on-a-vps": "self-hosting",
  "self-host-nextcloud-on-a-vps": "self-hosting",
  "self-host-odoo-on-a-vps": "self-hosting",
  "self-host-vaultwarden-on-a-vps": "self-hosting",
  "self-hosted-supabase-on-a-vps": "self-hosting",

  "best-self-hosted-paas": "alternatives",
  "coolify-alternatives": "alternatives",
  "coolify-vs-dokploy": "alternatives",
  "dokku-vs-caprover-vs-dokploy": "alternatives",
  "easypanel-vs-dokploy": "alternatives",
  "heroku-alternatives": "alternatives",
  "netlify-alternatives": "alternatives",
  "nginx-proxy-manager-vs-dokploy": "alternatives",
  "portainer-alternative": "alternatives",
  "railway-alternatives": "alternatives",
  "vercel-alternatives": "alternatives",
  "umami-vs-google-analytics": "alternatives",
  "umami-vs-plausible": "alternatives",
  "openseo-vs-semrush": "alternatives",
  "openseo-vs-ahrefs": "alternatives",
  "useful-github-repos": "alternatives",
};

export function hubOf(slug: string): string | null {
  return POST_HUB[slug] ?? null;
}

export function getHub(slug: string): Hub | null {
  return HUBS.find((h) => h.slug === slug) ?? null;
}

// Where a post lives. A post with no hub yet (the unit test catches it)
// falls back to the first hub rather than breaking the build.
export function postPath(slug: string): string {
  return `/i/blog/${hubOf(slug) ?? HUBS[0].slug}/${slug}`;
}

export function hubPath(hub: string): string {
  return `/i/blog/${hub}`;
}

export const BLOG_PATH = "/i/blog";

// Old /blog/<slug> addresses, for next.config.ts's permanent redirects.
export function legacyBlogRedirects(): { source: string; destination: string; permanent: true }[] {
  return [
    { source: "/blog", destination: BLOG_PATH, permanent: true },
    ...Object.keys(POST_HUB).map((slug) => ({ source: `/blog/${slug}`, destination: postPath(slug), permanent: true as const })),
  ];
}

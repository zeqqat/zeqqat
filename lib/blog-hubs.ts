// The blog's hubs (/i/blog/<hub>) and which hub each post sits in. A post's
// hub is part of its address (/i/blog/<hub>/<slug>), so it is decided once:
// moving a post later means another redirect. The old /blog/<slug> address
// redirects to the new one (next.config.ts), and a unit test fails while a
// post has no hub.

export type Hub = { slug: string; title: string; description: string; pillar?: { href: string; label: string } };

export const HUBS: Hub[] = [
  {
    slug: "mcp-gateways",
    title: "MCP gateways",
    description: "What an MCP gateway is, how it compares to running MCP servers directly, and which one fits your setup.",
    pillar: { href: "/i/mcp-gateway", label: "Connect your AI through Zeqqat MCP gateway" },
  },
  {
    slug: "mcp-security",
    title: "MCP security",
    description: "Keys, secrets, sign-in and what an AI agent should and shouldn't be allowed to do on your servers.",
    pillar: { href: "/i/mcp-gateway", label: "See how Zeqqat keeps keys away from your AI" },
  },
  {
    slug: "dokploy",
    title: "Dokploy",
    description: "Checks, fixes and how-tos for running apps on Dokploy, most of them things you can ask your AI to do.",
    pillar: { href: "/i/mcp-servers/dokploy", label: "Connect your AI to Dokploy" },
  },
  {
    slug: "self-hosting",
    title: "Self-hosting",
    description: "Running real apps on your own server: n8n, Supabase, Ghost, Nextcloud, OpenClaw and more.",
  },
  {
    slug: "alternatives",
    title: "Alternatives and comparisons",
    description: "Leaving Vercel, Heroku, Railway or Netlify, and how the self-hosted platforms compare.",
  },
];

export const POST_HUB: Record<string, string> = {
  "what-is-an-mcp-gateway": "mcp-gateways",
  "dokploy-mcp": "mcp-gateways",
  "dokploy-mcp-directly-vs-gateway": "mcp-gateways",
  "how-to-host-an-mcp-server-on-a-vps": "mcp-gateways",
  "self-hosted-claude": "mcp-gateways",

  "mcp-security": "mcp-security",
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

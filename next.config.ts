import type { NextConfig } from "next";
import { legacyBlogRedirects } from "./lib/blog-hubs";

// Everything here is constant per response. The Content-Security-Policy is
// not — it carries a per-request nonce — so it's set in middleware instead.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    // Server Actions carry session cookies, so their built-in Origin/Host
    // check is what stands between a logged-in user and a cross-site POST.
    // Naming the origin explicitly keeps that check correct behind
    // Cloudflare and Traefik, which both rewrite Host.
    serverActions: {
      allowedOrigins: [
        new URL(process.env.ZEQQAT_PUBLIC_URL ?? "http://localhost:3000").host,
      ],
    },
  },
  // The MCP URLs page used to be called Connections.
  async redirects() {
    return [
      // The docs moved under /i/docs and became fewer, fuller pages.
      { source: "/docs", destination: "/i/docs", permanent: true },
      { source: "/docs/self-host", destination: "/i/docs/self-host", permanent: true },
      { source: "/docs/agents", destination: "/i/docs", permanent: true },
      { source: "/docs/agents/overview", destination: "/i/docs/tools", permanent: true },
      { source: "/docs/agents/tools", destination: "/i/docs/tools", permanent: true },
      { source: "/docs/agents/permissions", destination: "/i/docs/permissions", permanent: true },
      { source: "/docs/agents/mcp-urls", destination: "/i/docs/permissions#mcp-urls", permanent: true },
      { source: "/docs/agents/connections", destination: "/i/docs/permissions#mcp-urls", permanent: true },
      { source: "/docs/agents/integrations", destination: "/i/docs/apps", permanent: true },
      { source: "/docs/agents/secrets", destination: "/i/docs/secrets", permanent: true },
      { source: "/docs/agents/errors", destination: "/i/docs/errors", permanent: true },
      // The demos live on the MCP gateway page.
      { source: "/demo", destination: "/i/mcp-gateway#replay", permanent: true },
      { source: "/demo/:slug", destination: "/i/mcp-gateway#replay", permanent: true },
      // One page per AI: /i/mcp-servers/dokploy/<ai>.
      { source: "/i/mcp-gateway/:ai", destination: "/i/mcp-servers/dokploy/:ai", permanent: true },
      // The usual addresses for these, and the ones first given to Google's OAuth review.
      { source: "/privacy-policy", destination: "/privacy", permanent: true },
      { source: "/terms-of-service", destination: "/terms", permanent: true },
      // The pages called "Dokploy Instances" are now "Apps".
      { source: "/:org/dokploy-instances/:path*", destination: "/:org/apps/:path*", permanent: true },
      { source: "/:org/:ws/dokploy-instances/:path*", destination: "/:org/:ws/apps/:path*", permanent: true },
      // An integration belongs to any app, not only Dokploy.
      { source: "/:org/dokploy-integrations/:path*", destination: "/:org/integrations/:path*", permanent: true },
      { source: "/:org/:ws/dokploy-integrations/:path*", destination: "/:org/:ws/integrations/:path*", permanent: true },
      // The blog moved under /i/blog/<hub> (lib/blog-hubs.ts).
      ...legacyBlogRedirects(),
    ];
  },
  async rewrites() {
    return [{ source: "/i/docs/:page.md", destination: "/i/docs/md/:page" }];
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;

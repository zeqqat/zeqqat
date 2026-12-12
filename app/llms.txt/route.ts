import { SITE_URL } from "../../lib/blog";

export const dynamic = "force-static";

// /llms.txt (llmstxt.org): where an agent visiting zeqqat.com finds what it
// can use without reading every page.
export function GET() {
  const body = `# Zeqqat

> The open source MCP gateway for Dokploy.

## Start here

- [MCP gateway](${SITE_URL}/i/mcp-gateway): connect any AI to ${SITE_URL}/mcp, then add your apps
- [Dokploy MCP server](${SITE_URL}/i/mcp-servers/dokploy): Dokploy through Zeqqat, every tool labeled read, create, edit or delete
- [Blog](${SITE_URL}/i/blog)

## Docs

- [Docs](${SITE_URL}/docs): what Zeqqat is and how to set it up
- [Self-hosting](${SITE_URL}/docs/self-host): run Zeqqat on your own Dokploy
- [Agent docs](${SITE_URL}/docs/agents): how agents use Zeqqat's tools
- [Releases](${SITE_URL}/releases): what changed in each version

## Logos

- [Logo files as JSON](${SITE_URL}/i/logo.json): every logo style with its SVG and PNG addresses (16 to 1024 px)
- [Logos page](${SITE_URL}/i/logo)

## Code

- [GitHub](https://github.com/zeqqat/zeqqat)
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

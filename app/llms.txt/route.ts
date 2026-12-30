import { SITE_URL } from "../../lib/blog";
import { CATALOG_PATH } from "../../lib/discovery-paths";
import { allDocs } from "../../lib/docs";
import { DIRECTORY_PATH, REQUESTABLE } from "../../lib/mcp-directory";

export const dynamic = "force-static";

// /llms.txt (llmstxt.org): where an agent visiting zeqqat.com finds what it
// can use without reading every page.
export function GET() {
  const body = `# Zeqqat

> One connection from your AI to your apps.

## Start here

- [Connect yourself](${SITE_URL}/auth.md): for an AI that can run commands, how to sign its person in or up and connect to ${SITE_URL}/mcp
- [AI Catalog](${SITE_URL}${CATALOG_PATH}): Zeqqat's MCP server and skill as JSON, for agents and registries that read Agentic Resource Discovery (ARD)
- [Run your own](${SITE_URL}/i/docs/self-host.md): for an AI installing Zeqqat on a person's server, the steps, and the [setup token](${SITE_URL}/i/docs/self-host#setup-token) its first account needs
- [One connection](${SITE_URL}/i/mcp-gateway): the steps for each AI to connect to ${SITE_URL}/mcp, no app needed first
- [Umami MCP server](${SITE_URL}/i/mcp-servers/umami): self-hosted Umami analytics through Zeqqat, a self-hosted alternative to a Google Analytics MCP
- [OpenSEO MCP server](${SITE_URL}/i/mcp-servers/openseo): OpenSEO through Zeqqat, Search Console, keywords, rankings and site audits in one SEO MCP
- [Coolify MCP server](${SITE_URL}/i/mcp-servers/coolify): Coolify through Zeqqat, deploy, logs, variables and backups, every tool labeled read, create, edit or delete
- [Dokploy MCP server](${SITE_URL}/i/mcp-servers/dokploy): Dokploy through Zeqqat, every tool labeled read, create, edit or delete
- [Openship MCP server](${SITE_URL}/i/mcp-servers/openship): Openship through Zeqqat, deploys, logs, rollbacks, domains and one-click apps, every tool labeled read, create, edit or delete
- [GitHub MCP server](${SITE_URL}/i/mcp-servers/github): GitHub through Zeqqat, CI logs, pull requests, issues and reviews on the repositories you pick, deletes off by default
- [Google Analytics MCP server](${SITE_URL}/i/mcp-servers/google-analytics): GA4 reports through Zeqqat, sign in with Google, read-only
- [Search Console MCP server](${SITE_URL}/i/mcp-servers/search-console): Google Search Console through Zeqqat, queries, positions, URL inspection and sitemaps
- [MCP servers](${SITE_URL}${DIRECTORY_PATH}): the apps Zeqqat connects today, and other MCP servers with where to install them
- [Why Zeqqat](${SITE_URL}/i/why-zeqqat): what Zeqqat does that plain MCP servers and hosted gateways don't
- [Who Zeqqat is for](${SITE_URL}/i/who-its-for): developers and teams who self-host, and who should use something else
- [What is MCP?](${SITE_URL}/i/blog/mcp-gateways/what-is-mcp): MCP in plain words, a real example with Search Console, and how to try it in Claude or ChatGPT
- [What your AI can reach](${SITE_URL}/i/blog/mcp-security/what-can-your-ai-access): how to see which apps Claude and ChatGPT can open, what they may do there without asking, and how to remove it
- [The best MCP gateways compared](${SITE_URL}/i/blog/mcp-gateways/best-mcp-gateways): Zeqqat next to Zapier MCP, Composio, Arcade, Docker, agentgateway, ContextForge, MetaMCP and Mintive
- [Every MCP gateway](${SITE_URL}/i/mcp-gateways): a list of open source, hosted and enterprise MCP gateways, one line each with a link to its own site
- [Blog](${SITE_URL}/i/blog)
- [Ask your AI](${SITE_URL}/i/blog/ask-your-ai): real questions asked of Claude through Zeqqat, GitHub CI failures, a GA4 weekly report and Search Console indexing
- [Blog authors](${SITE_URL}/i/blog/authors)

## Other MCP servers (not on Zeqqat yet)

${REQUESTABLE.map((a) => `- [${a.name} MCP server](${SITE_URL}${DIRECTORY_PATH}/${a.slug}): ${a.official ? "official server" : "community server"}, install it from ${a.install.href}`).join("\n")}

## Docs

${allDocs()
  .map((d) => `- [${d.title}](${SITE_URL}/i/docs/${d.slug}.md): ${d.description}`)
  .join("\n")}
- [Releases](${SITE_URL}/releases): what changed in each version

## Logos

- [Logo files as JSON](${SITE_URL}/i/logo.json): every logo style with its SVG and PNG addresses (16 to 1024 px)
- [Logos page](${SITE_URL}/i/logo)

## Code

- [GitHub](https://github.com/zeqqat/zeqqat)
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

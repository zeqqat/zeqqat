import type { Metadata } from "next";
import Link from "next/link";
import { ConnectBar } from "@/components/ipages/Connect";
import { GatewayDiagram } from "@/components/ipages/GatewayDiagram";
import { AiChips, JsonLd, crumbs } from "@/components/ipages/Parts";
import { ReplayDemo } from "@/components/ipages/ReplayDemo";
import { getAllPosts, SITE_URL } from "@/lib/blog";
import { hubOf, postPath } from "@/lib/blog-hubs";
import { appCatalog, connectPrompt, DIAGRAM_GROUPS } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "One connection from your AI to your apps | Zeqqat",
  absolute: true,
  description:
    "Connect your AI to Zeqqat once and it reaches all your apps. Zeqqat holds the keys, decides what each agent may do and logs every call.",
  path: "/i/mcp-gateway",
});

const MCP_URL = `${SITE_URL}/mcp`;

export default function McpGatewayPillar() {
  const dokploy = appCatalog("dokploy");
  const posts = getAllPosts().filter((p) => hubOf(p.slug) === "mcp-gateways");
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "One connection", path: "/i/mcp-gateway" }])} />
      <h1 className="ip-h1 ip-center">One connection from your AI to your apps</h1>
      <div className="ip-center-row">
        <ConnectBar mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL)} more={{ href: "#ais", label: "Steps for your AI" }} />
      </div>
      <GatewayDiagram
        groups={DIAGRAM_GROUPS}
        app={{ name: "Dokploy", logo: "/logos/dokploy-dark.svg", href: "/i/mcp-servers/dokploy", detail: dokploy ? `${dokploy.total} actions` : "" }}
      />
      <p className="ip-lede ip-center">
        Zeqqat sits between your AI and your apps. Your AI connects once. Zeqqat holds the keys, decides what each agent may
        do, and logs every call.
      </p>

      <section className="ip-section" id="replay">
        <h2 className="ip-h2">What Zeqqat does</h2>
        <p className="ip-sub">Real runs through Zeqqat on a real Dokploy, replayed. Only the names are changed.</p>
        <ReplayDemo />
      </section>

      <section className="ip-section" id="ais">
        <h2 className="ip-h2">Steps for your AI</h2>
        <AiChips href={(a) => `/i/mcp-servers/dokploy/${a.slug}`} />
        <p className="ip-small">
          Using something else? Add <code>{MCP_URL}</code> as a remote MCP server and sign in when it asks. Your apps:{" "} <Link href="/i/mcp-servers/dokploy">The Dokploy MCP server</Link> ·{" "}
          <Link href="/i/mcp-servers/umami">Umami MCP</Link> · <Link href="/i/mcp-servers/openseo">OpenSEO MCP</Link> · <Link href="/i/mcp-servers/coolify">Coolify MCP</Link> · <Link href="/i/mcp-servers/openship">Openship MCP</Link> · <Link href="/i/mcp-servers/github">GitHub MCP</Link> ·{" "}
          <Link href="/i/mcp-servers/google-analytics">Google Analytics MCP</Link> · <Link href="/i/mcp-servers/search-console">Search Console MCP</Link>. Choosing a gateway? <Link href="/i/why-zeqqat">Why Zeqqat</Link> ·{" "}
          <Link href="/i/who-its-for">Who it&apos;s for</Link> · <Link href="/i/blog/mcp-gateways/best-mcp-gateways">MCP gateways compared</Link> ·{" "}
          <Link href="/i/mcp-gateways">Every MCP gateway</Link>.
        </p>
      </section>

      {posts.length > 0 && (
        <section className="ip-section ip-more">
          <h2>From the blog</h2>
          <ul>
            {posts.map((p) => (
              <li key={p.slug}>
                <Link href={postPath(p.slug)}>{p.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

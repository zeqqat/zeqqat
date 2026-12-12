import type { Metadata } from "next";
import Link from "next/link";
import { ConnectTabs } from "@/components/ipages/Connect";
import { AddDokploy, KindTable } from "@/components/ipages/DokploySteps";
import { AiChips, Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { getAllPosts, SITE_URL } from "@/lib/blog";
import { hubOf, postPath } from "@/lib/blog-hubs";
import { DOKPLOY_EXAMPLES, appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Dokploy MCP server: connect Dokploy to your AI safely | Zeqqat",
  absolute: true,
  description:
    "Connect Dokploy MCP to Claude, ChatGPT, Gemini or Cursor through Zeqqat MCP gateway. Your AI never sees your Dokploy API key, every tool is labeled, and deletes are off by default.",
  path: "/i/mcp-servers/dokploy",
});

const MCP_URL = `${SITE_URL}/mcp`;

export default function DokployMcpPage() {
  const c = appCatalog("dokploy");
  const posts = getAllPosts().filter((p) => ["dokploy-mcp", "dokploy-mcp-directly-vs-gateway", "ai-agent-dokploy-api-key", "claude-dokploy-secrets"].includes(p.slug) || hubOf(p.slug) === "dokploy").slice(0, 8);
  return (
    <div className="ip-wide">
      <JsonLd
        data={crumbs(SITE_URL, [
          { name: "MCP servers", path: "/i/mcp-servers" },
          { name: "Dokploy MCP server", path: "/i/mcp-servers/dokploy" },
        ])}
      />
      <p className="ip-kicker">
        <Link href="/i/mcp-servers">MCP servers</Link> › Dokploy
      </p>
      <p className="ip-mono ip-dim">Dokploy MCP server</p>
      <h1 className="ip-h1">Connect Dokploy MCP to your AI through Zeqqat MCP gateway</h1>
      <p className="ip-lede">
        A Dokploy API key lets an agent do anything: read your env variables, change settings, delete projects and databases. Zeqqat gives
        your AI Dokploy without the key, and only the tools you allow.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect your AI</h2>
          <ConnectTabs mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "Dokploy")} />
          <p className="ip-small">Steps for a specific AI:</p>
          <AiChips href={(a) => `/i/mcp-servers/dokploy/${a.slug}`} />
        </div>
        <div>
          <h2 className="ip-h2">2. Add your Dokploy</h2>
          <AddDokploy />
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">3. Ask</h2>
        <Examples items={DOKPLOY_EXAMPLES} />
      </section>

      {c && (
        <section className="ip-section">
          <h2 className="ip-h2">Every Dokploy tool, labeled</h2>
          <KindTable c={c} />
        </section>
      )}

      {posts.length > 0 && (
        <section className="ip-section ip-more">
          <h2>Read more</h2>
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

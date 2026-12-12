import type { Metadata } from "next";
import Link from "next/link";
import { ConnectBar } from "@/components/ipages/Connect";
import { GatewayDiagram, type DiagramGroup } from "@/components/ipages/GatewayDiagram";
import { AiChips, JsonLd, crumbs } from "@/components/ipages/Parts";
import { ReplayDemo } from "@/components/ipages/ReplayDemo";
import { getAllPosts, SITE_URL } from "@/lib/blog";
import { hubOf, postPath } from "@/lib/blog-hubs";
import { appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "MCP gateway: one connection from your AI to every app | Zeqqat",
  absolute: true,
  description:
    "An MCP gateway sits between your AI and your apps. Connect Claude, ChatGPT, Gemini or Cursor once; Zeqqat holds the keys, decides what each agent may do and logs every call.",
  path: "/i/mcp-gateway",
});

const MCP_URL = `${SITE_URL}/mcp`;

// One card per maker; a maker's apps take turns on it.
const GROUPS: DiagramGroup[] = [
  {
    maker: "Anthropic",
    items: [
      { name: "Claude", logo: "/logos/claude.svg", href: "/i/mcp-gateway/claude" },
      { name: "Claude Code", logo: "/logos/claude-code.svg", href: "/i/mcp-gateway/claude-code" },
    ],
  },
  {
    maker: "OpenAI",
    items: [
      { name: "ChatGPT", logo: "/logos/chatgpt.svg", href: "/i/mcp-gateway/chatgpt" },
      { name: "Codex", logo: "/logos/codex.svg" },
    ],
  },
  {
    maker: "Google",
    items: [
      { name: "Gemini", logo: "/logos/gemini.svg", href: "/i/mcp-gateway/gemini" },
      { name: "Antigravity", logo: "/logos/antigravity.svg" },
    ],
  },
  { maker: "Cursor", items: [{ name: "Cursor", logo: "/logos/cursor.svg", href: "/i/mcp-gateway/cursor" }] },
  { maker: "VS Code", items: [{ name: "VS Code", logo: "/logos/vscode.svg" }] },
  { maker: "Perplexity", items: [{ name: "Perplexity", logo: "/logos/perplexity.svg", href: "/i/mcp-gateway/perplexity" }] },
];

export default function McpGatewayPillar() {
  const dokploy = appCatalog("dokploy");
  const posts = getAllPosts().filter((p) => hubOf(p.slug) === "mcp-gateways");
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "MCP gateway", path: "/i/mcp-gateway" }])} />
      <h1 className="ip-h1 ip-center">MCP gateway: one connection from your AI to every app, with Zeqqat</h1>
      <div className="ip-center-row">
        <ConnectBar mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL)} more={{ href: "#ais", label: "Steps for your AI" }} />
      </div>
      <GatewayDiagram
        groups={GROUPS}
        app={{ name: "Dokploy", logo: "/logos/dokploy-dark.svg", href: "/i/mcp-servers/dokploy", detail: dokploy ? `${dokploy.total} actions` : "" }}
      />
      <p className="ip-lede ip-center">
        An MCP gateway sits between your AI and your apps. Your AI connects once. The gateway holds the keys, decides what each agent may
        do, and logs every call.
      </p>

      <section className="ip-section">
        <h2 className="ip-h2">What Zeqqat does</h2>
        <p className="ip-sub">Real runs through Zeqqat on a real Dokploy, replayed. Only the names are changed.</p>
        <ReplayDemo />
      </section>

      <section className="ip-section" id="ais">
        <h2 className="ip-h2">Steps for your AI</h2>
        <AiChips href={(a) => `/i/mcp-gateway/${a.slug}`} />
        <p className="ip-small">
          Using something else? Add <code>{MCP_URL}</code> as a remote MCP server and sign in when it asks. Your apps:{" "}
          <Link href="/i/mcp-servers">MCP servers you can connect</Link>.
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

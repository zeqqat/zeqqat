import type { Metadata } from "next";
import Link from "next/link";
import { ConnectBar } from "@/components/ipages/Connect";
import { JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { APP_PAGES, appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "MCP servers you can connect to your AI through Zeqqat",
  absolute: true,
  description: "Every app you can connect to Claude, ChatGPT, Gemini or Cursor through Zeqqat MCP gateway, with every tool labeled read, create, edit or delete.",
  path: "/i/mcp-servers",
});

const MCP_URL = `${SITE_URL}/mcp`;

// The apps pillar: every app Zeqqat reaches, each with its own page.
export default function McpServersPillar() {
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "MCP servers", path: "/i/mcp-servers" }])} />
      <h1 className="ip-h1">MCP servers you can connect through Zeqqat</h1>
      <p className="ip-lede">
        Connect your AI to Zeqqat once, then add your apps. Every app&apos;s tools are labeled read, create, edit or delete, and you choose
        which ones each agent gets.
      </p>
      <ConnectBar mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL)} more={{ href: "/i/mcp-gateway#ais", label: "Steps for your AI" }} />
      <section className="ip-section">
        <h2 className="ip-h2">Apps</h2>
        <div className="ip-grid">
          {APP_PAGES.map((a) => {
            const c = appCatalog(a.slug);
            return (
              <Link key={a.slug} href={`/i/mcp-servers/${a.slug}`} className="ip-appcard">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.darkLogo} alt="" className="ip-tile-img" />
                <span>
                  <b>{a.name} MCP server</b>
                  {c && (
                    <small>
                      {c.total} tools: {c.read} read, {c.create} create, {c.edit} edit, {c.delete} delete
                    </small>
                  )}
                </span>
                <span className="ip-arrow">→</span>
              </Link>
            );
          })}
        </div>
      </section>
      <section className="ip-section">
        <h2 className="ip-h2">How it works</h2>
        <ol className="ip-ol ip-ol-row">
          <li>
            <b>Connect your AI</b> to <code>{MCP_URL}</code> and sign in.
          </li>
          <li>
            <b>Add your app</b> in Zeqqat with its key. The key stays encrypted and never reaches the AI.
          </li>
          <li>
            <b>Ask.</b> Your AI finds the right tool, Zeqqat checks it&apos;s allowed and logs the call.
          </li>
        </ol>
      </section>
    </div>
  );
}

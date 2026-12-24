import type { Metadata } from "next";
import Link from "next/link";
import { AiPicker } from "@/components/ipages/AiPicker";
import { ConnectBar } from "@/components/ipages/Connect";
import { GatewayDiagram } from "@/components/ipages/GatewayDiagram";
import { AiSteps, JsonLd, crumbs } from "@/components/ipages/Parts";
import { ReplayDemo } from "@/components/ipages/ReplayDemo";
import { getAllPosts, SITE_URL } from "@/lib/blog";
import { hubOf, postPath } from "@/lib/blog-hubs";
import { AI_PAGES, connectPrompt, DIAGRAM_GROUPS } from "@/lib/ipages";
import { BUILT_IN, DIRECTORY_PATH } from "@/lib/mcp-directory";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "One connection from your AI to your apps | Zeqqat",
  absolute: true,
  description:
    "Connect Claude, ChatGPT, Gemini, Cursor or any AI to Zeqqat, with the steps for each one. Zeqqat holds the keys, decides what each agent may do and logs every call.",
  path: "/i/mcp-gateway",
});

const MCP_URL = `${SITE_URL}/mcp`;

// The general page: connecting the AI is the first thing on it, with no app
// named. Apps come after.
export default function McpGatewayPillar() {
  const posts = getAllPosts().filter((p) => hubOf(p.slug) === "mcp-gateways");
  const prompt = connectPrompt(MCP_URL);
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "One connection", path: "/i/mcp-gateway" }])} />
      <h1 className="ip-h1 ip-center">One connection from your AI to your apps</h1>
      <p className="ip-lede ip-center">
        Zeqqat sits between your AI and your apps. Your AI connects once. Zeqqat holds the keys, decides what each agent may
        do, and logs every call.
      </p>
      <div className="ip-center-row">
        <ConnectBar mcpUrl={MCP_URL} prompt={prompt} more={{ href: "#ais", label: "Steps for your AI" }} />
      </div>

      <section className="ip-section" id="ais">
        <h2 className="ip-h2">Connect your AI</h2>
        <p className="ip-sub">Pick yours. This is the first step, and you don&apos;t need an app for it.</p>
        <AiPicker
          ais={AI_PAGES.map((a) => ({
            slug: a.slug,
            name: a.name,
            logo: a.logo,
            panel: <AiSteps ai={a} mcpUrl={MCP_URL} prompt={prompt} />,
          }))}
        />
        <p className="ip-small">
          Using something else? Add <code>{MCP_URL}</code> as a remote MCP server and sign in when it asks. Want your own Zeqqat?{" "}
          <Link href="/i/docs/self-host">Run it on your server</Link>.
        </p>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">Then add your apps</h2>
        <p className="ip-sub">
          Add them in Zeqqat whenever you like. Your AI reaches each one right away, with nothing to reconnect. Any other app works
          from its OpenAPI spec or its MCP link.
        </p>
        <div className="ip-chips">
          {BUILT_IN.map((b) => (
            <Link key={b.slug} href={`${DIRECTORY_PATH}/${b.slug}`} className="ip-chip">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.logo} alt="" />
              {b.name}
            </Link>
          ))}
          <Link href={DIRECTORY_PATH} className="ip-chip">
            All MCP servers
          </Link>
        </div>
      </section>

      <GatewayDiagram
        groups={DIAGRAM_GROUPS}
        app={{ name: "Your apps", logo: "/logos/apps.svg", href: DIRECTORY_PATH, kind: "with an API", detail: "via OpenAPI or MCP" }}
        note={false}
      />

      <section className="ip-section" id="replay">
        <h2 className="ip-h2">What Zeqqat does</h2>
        <p className="ip-sub">One question, answered from the apps you connect. The tools and the rules are real, the names and numbers are examples.</p>
        <ReplayDemo />
      </section>

      <section className="ip-section ip-more">
        <h2>Read next</h2>
        <ul>
          <li>
            <Link href="/i/why-zeqqat">Why Zeqqat</Link>
          </li>
          <li>
            <Link href="/i/who-its-for">Who it&apos;s for</Link>
          </li>
          <li>
            <Link href="/i/mcp-gateways">Every MCP gateway</Link>
          </li>
          {posts.map((p) => (
            <li key={p.slug}>
              <Link href={postPath(p.slug)}>{p.title}</Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

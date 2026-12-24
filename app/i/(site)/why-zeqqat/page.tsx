import type { Metadata } from "next";
import Link from "next/link";
import { ConnectBar } from "@/components/ipages/Connect";
import { Faq } from "@/components/ipages/AppSteps";
import { JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Why Zeqqat: one connection from your AI to your own apps | Zeqqat",
  absolute: true,
  description:
    "Why use Zeqqat instead of plain MCP servers or a hosted gateway: read, create, edit and delete rules, secrets your AI never reads, one log, any API, free and open source.",
  path: "/i/why-zeqqat",
});

const MCP_URL = `${SITE_URL}/mcp`;

const REASONS: { title: string; body: string; href?: string; link?: string }[] = [
  {
    title: "Your AI can't do more than you allow",
    body: "An API key can usually do anything its owner can. In Zeqqat every tool is read, create, edit or delete, a new MCP URL can't delete anything, and a policy can allow exact tools. A blocked call never reaches your server.",
    href: "/i/docs/permissions",
    link: "Permissions",
  },
  {
    title: "Your AI never reads your secrets",
    body: "Infrastructure results are full of passwords and tokens. Zeqqat swaps them for handles. The AI can still copy a database URL into an app's settings, but the value is only filled in on the way to your server.",
    href: "/i/docs/secrets",
    link: "Secrets",
  },
  {
    title: "One URL for every AI",
    body: "Claude, Claude Code, ChatGPT, Cursor and your teammates' agents all sign in to the same address. Add an app once and every AI on that URL gets it, with the same rules.",
    href: "/i/mcp-gateway",
    link: "How it works",
  },
  {
    title: "One record of what happened",
    body: "Every call is logged with the person, the AI, the tool, its inputs and the reason the AI gave. When something changes on a server, you know who asked for it.",
  },
  {
    title: "Any app with an API",
    body: "Dokploy, Coolify, Openship, GitHub, Google Analytics, Search Console, Umami and OpenSEO are ready to add. Any other app works from its OpenAPI spec or its MCP link. Your AI finds the tool it needs by search instead of loading hundreds into its context.",
    href: "/i/docs/apps",
    link: "Apps",
  },
  {
    title: "Free, open source, yours to run",
    body: "Zeqqat is Apache 2.0. Use zeqqat.com for free, or install it on your own Dokploy or Coolify, so your keys never leave your server. No per-call bill.",
    href: "/i/docs/self-host",
    link: "Self-host",
  },
];

const COMPARE: { name: string; href: string }[] = [
  { name: "Zapier MCP", href: "/i/blog/mcp-gateways/zapier-mcp-vs-zeqqat" },
  { name: "Composio", href: "/i/blog/mcp-gateways/composio-alternatives" },
  { name: "Docker MCP Gateway", href: "/i/blog/mcp-gateways/docker-mcp-gateway-vs-zeqqat" },
  { name: "Arcade", href: "/i/blog/mcp-gateways/arcade-vs-zeqqat" },
  { name: "Smithery", href: "/i/blog/mcp-gateways/smithery-alternative" },
  { name: "MintMCP (Mintive)", href: "/i/blog/mcp-gateways/mintmcp-vs-zeqqat" },
  { name: "agentgateway", href: "/i/blog/mcp-gateways/agentgateway-vs-zeqqat" },
  { name: "MetaMCP", href: "/i/blog/mcp-gateways/metamcp-vs-zeqqat" },
  { name: "IBM ContextForge", href: "/i/blog/mcp-gateways/contextforge-vs-zeqqat" },
];

const FAQ: [string, string][] = [
  [
    "Why not connect my AI to each app's MCP server directly?",
    "You can. Then each AI app holds its own copy of each key, the AI can do whatever the key can, and there is no single record of what it did. Zeqqat puts one set of rules and one log in front of all of them.",
  ],
  ["Is Zeqqat really free?", "Yes. zeqqat.com is free, and the code is Apache 2.0 so you can run your own copy."],
  [
    "What does Zeqqat not do?",
    "It doesn't run MCP servers for you, it doesn't route your AI's model traffic, and it doesn't have a catalog of SaaS apps like Gmail or Slack.",
  ],
];

export default function WhyZeqqatPage() {
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "Why Zeqqat", path: "/i/why-zeqqat" }])} />
      <h1 className="ip-h1">Why Zeqqat</h1>
      <p className="ip-lede">
        Giving an AI your API key gives it everything the key can do. Zeqqat sits between your AI and your apps, so it gets exactly what you
        allow, never sees your secrets, and leaves a record of every call.
      </p>

      <section className="ip-section">
        <div className="ip-grid">
          {REASONS.map((r) => (
            <div key={r.title} className="ip-steps-card">
              <h3>{r.title}</h3>
              <p className="ip-sub">{r.body}</p>
              {r.href && (
                <p className="ip-small">
                  <Link href={r.href}>{r.link}</Link>
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">Zeqqat next to the other ways</h2>
        <table className="ip-table">
          <thead>
            <tr>
              <th></th>
              <th>MCP servers directly</th>
              <th>Hosted SaaS gateways</th>
              <th>Zeqqat</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">What the AI may do</th>
              <td>What the key can do</td>
              <td>Apps you pick</td>
              <td>Read, create, edit, delete, per URL and per tool</td>
            </tr>
            <tr>
              <th scope="row">Secrets in results</th>
              <td>Depends on the server</td>
              <td>Depends on the service</td>
              <td>Hidden behind handles</td>
            </tr>
            <tr>
              <th scope="row">Your own servers</th>
              <td>If the app has an MCP server</td>
              <td>Only apps in their catalog</td>
              <td>Any OpenAPI spec or MCP server</td>
            </tr>
            <tr>
              <th scope="row">Record of calls</th>
              <td>In each AI app</td>
              <td>In their dashboard</td>
              <td>One log, with the AI&apos;s reason</td>
            </tr>
            <tr>
              <th scope="row">Run it yourself</th>
              <td>Yes</td>
              <td>Rarely, or on enterprise plans</td>
              <td>Yes, free</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">Compare Zeqqat with</h2>
        <div className="ip-chips">
          {COMPARE.map((c) => (
            <Link key={c.href} href={c.href} className="ip-chip">
              {c.name}
            </Link>
          ))}
        </div>
        <p className="ip-small">
          Or see them all in <Link href="/i/blog/mcp-gateways/best-mcp-gateways">the best MCP gateways in 2026</Link>.
        </p>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">Connect your AI</h2>
        <ConnectBar mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL)} more={{ href: "/i/who-its-for", label: "Who it's for" }} />
      </section>

      <section className="ip-section lp-faq">
        <h2 className="ip-h2">Questions</h2>
        <Faq items={FAQ} />
      </section>
    </div>
  );
}

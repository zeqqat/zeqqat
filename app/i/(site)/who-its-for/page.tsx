import type { Metadata } from "next";
import Link from "next/link";
import { ConnectBar } from "@/components/ipages/Connect";
import { Faq } from "@/components/ipages/AppSteps";
import { JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Who Zeqqat is for: developers and teams who self-host | Zeqqat",
  absolute: true,
  description:
    "Zeqqat is one connection from your AI to your apps, open source and built for people who run their own servers and apps and want their AI to work on them safely. Who it fits, and who it doesn't.",
  path: "/i/who-its-for",
});

const MCP_URL = `${SITE_URL}/mcp`;

const FITS: { who: string; why: string }[] = [
  {
    who: "Solo developers who self-host",
    why: "You run your apps on a VPS with Dokploy and use Claude, Cursor or ChatGPT every day. You want the AI to check deploys, read logs and fix config without holding a key that can delete your server.",
  },
  {
    who: "Small teams sharing servers",
    why: "Several people, several AIs, the same servers. Each person signs in to one MCP URL with their own role. Nobody shares a key, and taking access back is one click.",
  },
  {
    who: "Freelancers and agencies with client servers",
    why: "Add each client's server as its own instance. Let your AI change staging and only read production, and keep a record of every call to show what was done.",
  },
  {
    who: "Anyone with self-hosted apps that have an API",
    why: "Umami, OpenSEO, or a tool you built. Paste its OpenAPI spec or MCP link, and your AI gets every endpoint, found by search, each labeled read, create, edit or delete.",
  },
];

const NOT: { who: string; instead: string; href: string }[] = [
  {
    who: "Your AI mostly needs SaaS apps like Gmail, Slack or a CRM",
    instead: "Zapier MCP or Composio have catalogs of thousands of SaaS apps with the sign-in handled for you.",
    href: "/i/blog/mcp-gateways/zapier-mcp-vs-zeqqat",
  },
  {
    who: "You need compliance certificates for a company-wide rollout",
    instead: "Enterprise gateways like Mintive list SOC 2 and SIEM export. Zeqqat claims no certificates.",
    href: "/i/blog/mcp-gateways/mintmcp-vs-zeqqat",
  },
  {
    who: "You want to run MCP servers in containers on your laptop",
    instead: "Docker MCP Gateway does that. Zeqqat connects to servers and APIs that are already running.",
    href: "/i/blog/mcp-gateways/docker-mcp-gateway-vs-zeqqat",
  },
];

const FAQ: [string, string][] = [
  ["Do I need to self-host Zeqqat to use it?", "No. zeqqat.com is free. Self-host it when you want your API keys to stay on your own server."],
  ["I only use one AI and one app. Is Zeqqat worth it?", "If the app can deploy, delete or show secrets, yes: you get rules on what the AI may do and a record of what it did. If the app is harmless, you may not need a gateway yet."],
  ["Which AIs work with Zeqqat?", "Any AI that can add a remote MCP server: Claude, Claude Code, ChatGPT, Cursor, Gemini, Windsurf, Perplexity and others."],
  ["Which apps can I connect?", "Dokploy, Coolify, Openship, GitHub, Google Analytics, Search Console, Umami and OpenSEO are ready to add. Any other app works if it has an OpenAPI spec or an MCP server and takes an API key."],
];

export default function WhoItsForPage() {
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "Who Zeqqat is for", path: "/i/who-its-for" }])} />
      <h1 className="ip-h1">Who Zeqqat is for</h1>
      <p className="ip-lede">
        Zeqqat is for people who run their own servers and apps, and want their AI to work on them without handing it the keys. If you self-host
        and use Claude, ChatGPT or Cursor, it was built for you.
      </p>

      <section className="ip-section">
        <h2 className="ip-h2">It fits you if</h2>
        <div className="ip-grid">
          {FITS.map((f) => (
            <div key={f.who} className="ip-steps-card">
              <h3>{f.who}</h3>
              <p className="ip-sub">{f.why}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">What you get</h2>
        <ul className="ip-sub">
          <li>One URL every AI you use signs in to, from Claude on the web to Claude Code in a terminal.</li>
          <li>Every tool labeled read, create, edit or delete. Delete is off until you turn it on.</li>
          <li>Secrets in results replaced with handles your AI can pass on but never read.</li>
          <li>One activity log with every call, its inputs, the AI that made it and the reason it gave.</li>
          <li>Free on zeqqat.com, or on your own Dokploy or Coolify, open source under Apache 2.0.</li>
        </ul>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">It&apos;s probably not for you if</h2>
        <table className="ip-table">
          <tbody>
            {NOT.map((n) => (
              <tr key={n.who}>
                <th scope="row">{n.who}</th>
                <td>
                  {n.instead} <Link href={n.href}>Compare</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">Try it</h2>
        <ConnectBar mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL)} more={{ href: "/i/mcp-gateway", label: "How it works" }} />
      </section>

      <section className="ip-section lp-faq">
        <h2 className="ip-h2">Questions</h2>
        <Faq items={FAQ} />
      </section>

      <section className="ip-section ip-more">
        <h2>Read next</h2>
        <ul>
          <li>
            <Link href="/i/why-zeqqat">Why Zeqqat</Link>
          </li>
          <li>
            <Link href="/i/blog/mcp-gateways/best-mcp-gateways">The best MCP gateways in 2026, compared</Link>
          </li>
          <li>
            <Link href="/i/docs/self-host">Self-host Zeqqat on Dokploy</Link>
          </li>
          <li>
            <Link href="/i/docs/self-host-coolify">Self-host Zeqqat on Coolify</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

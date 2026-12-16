import type { Metadata } from "next";
import Link from "next/link";
import { ConnectTabs } from "@/components/ipages/Connect";
import { AddUmami, AppKindTable, Faq } from "@/components/ipages/AppSteps";
import { Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { UMAMI_EXAMPLES } from "@/lib/app-ipages";
import { appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Umami MCP server: a self-hosted Google Analytics MCP | Zeqqat",
  absolute: true,
  description:
    "Connect your self-hosted Umami analytics to Claude, ChatGPT or Cursor through Zeqqat. Ask about visitors, top pages, referrers and funnels. Your Umami API key stays hidden.",
  path: "/i/mcp-servers/umami",
});

const MCP_URL = `${SITE_URL}/mcp`;

const FAQ: [string, string][] = [
  [
    "Is there an Umami MCP server?",
    "Umami can turn on an MCP server of its own on a self-hosted install. Zeqqat takes a different route: it calls Umami's API with your API key, so your AI gets every endpoint Umami has, found by search, and the key never reaches the AI.",
  ],
  [
    "Can I use Umami instead of a Google Analytics MCP?",
    "Yes, if Umami already tracks your site. You ask the same questions (visitors, top pages, referrers, countries, campaigns, funnels) and the data comes from your own server instead of Google's.",
  ],
  [
    "Does it work with Umami Cloud?",
    "Zeqqat is built for self-hosted Umami. You paste your install's address and an API key from its settings.",
  ],
  [
    "Can my AI delete a website or its data in Umami?",
    "Not unless you allow it. Deleting or resetting a website is a delete tool, and delete is off on a new MCP URL. A blocked call never reaches Umami.",
  ],
  [
    "Does my AI see my Umami API key?",
    "No. You give the key to Zeqqat, which stores it encrypted and adds it to each request itself. Your AI signs in to Zeqqat instead.",
  ],
  ["Which AIs work with it?", "Any AI that can add a remote MCP server: Claude, Claude Code, ChatGPT, Cursor, Gemini, Perplexity and others."],
];

export default function UmamiMcpPage() {
  const c = appCatalog("umami");
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "Umami MCP server", path: "/i/mcp-servers/umami" }])} />
      <p className="ip-kicker">MCP servers › Umami</p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logos/umami.png" alt="" className="ip-title-logo" />
        <h1 className="ip-h1">Umami MCP: ask your AI about your website traffic</h1>
      </div>
      <p className="ip-lede">
        Umami is open source analytics you run yourself. Connect it to Claude, ChatGPT or Cursor through Zeqqat and ask about visitors, pages,
        referrers and funnels in plain words, like a Google Analytics MCP but with the data on your own server.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect your AI</h2>
          <ConnectTabs mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "Umami")} />
          <p className="ip-small">Your AI signs in to Zeqqat once and reaches every app you add.</p>
        </div>
        <div>
          <h2 className="ip-h2">2. Add your Umami</h2>
          <AddUmami />
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">3. Ask</h2>
        <Examples items={UMAMI_EXAMPLES} />
      </section>

      {c && (
        <section className="ip-section">
          <h2 className="ip-h2">Every Umami tool, labeled</h2>
          <p className="ip-sub">
            Zeqqat gives your AI all of Umami&apos;s API, found by search. Every tool has a kind, and each MCP URL decides which kinds, or which
            single tools, its agents get.
          </p>
          <AppKindTable
            c={c}
            app="Umami"
            meaning={{
              read: "Reads stats, events, sessions, funnels and settings. Changes nothing.",
              create: "Adds something new, like a website, a goal, a funnel or an annotation",
              edit: "Changes something that exists, like a website's settings or a team",
              delete: "Removes a website, its data, a team or a user",
            }}
          />
        </section>
      )}

      <section className="ip-section">
        <h2 className="ip-h2">Umami MCP or Google Analytics MCP?</h2>
        <p className="ip-sub">
          Google&apos;s own Google Analytics MCP server runs on your computer, signs in with your Google credentials and can only read. It fits
          if your site already uses Google Analytics.
        </p>
        <p className="ip-sub">
          Umami through Zeqqat fits if you track your site with Umami: the data stays on your server, your AI signs in once to a hosted
          address instead of a program on each computer, and you choose what it may change, like adding a goal or a note, while deletes
          stay off.
        </p>
      </section>

      <section className="ip-section lp-faq">
        <h2 className="ip-h2">Questions</h2>
        <Faq items={FAQ} />
        <p className="ip-small">
          More in the docs: <Link href="/i/docs/get-started">Get started</Link> · <Link href="/i/docs/apps">Apps</Link> ·{" "}
          <Link href="/i/docs/permissions">Permissions</Link>
        </p>
      </section>

      <section className="ip-section ip-more">
        <h2>Other apps</h2>
        <ul>
          <li>
            <Link href="/i/mcp-servers/openseo">OpenSEO MCP server: Search Console and keyword data for your AI</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/dokploy">Dokploy MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-gateway">How one connection works</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

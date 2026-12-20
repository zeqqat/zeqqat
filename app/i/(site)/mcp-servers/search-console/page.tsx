import type { Metadata } from "next";
import Link from "next/link";
import { ConnectTabs } from "@/components/ipages/Connect";
import { AddGoogle, AppKindTable, Faq } from "@/components/ipages/AppSteps";
import { Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { GSC_EXAMPLES } from "@/lib/app-ipages";
import { appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Google Search Console MCP server: queries and indexing in Claude | Zeqqat",
  absolute: true,
  description:
    "Connect Google Search Console to Claude, ChatGPT or Cursor through Zeqqat. Ask which queries you rank for, why a page isn't indexed, and submit sitemaps. Sign in with Google, nothing to install.",
  path: "/i/mcp-servers/search-console",
});

const MCP_URL = `${SITE_URL}/mcp`;

const FAQ: [string, string][] = [
  [
    "Is there an official Search Console MCP server?",
    "Google doesn't publish one. Community servers exist; the popular ones run on your computer with Python and need a Google Cloud OAuth client or a service account that you set up. Zeqqat needs none of that: you sign in with Google and add it to the same MCP URL as your other apps.",
  ],
  [
    "Can my AI remove my site from Search Console?",
    "Not unless you allow it. Removing a site or a sitemap is a delete tool, and delete is off on a new MCP URL. Submitting a sitemap is an edit tool, so an AI that should only read can have edit turned off.",
  ],
  [
    "Which sites can it see?",
    "The sites your Google account can open in Search Console: domain properties and URL-prefix properties, with the permission you already have on each.",
  ],
  [
    "Does my AI see my Google account?",
    "No. Google gives the token to Zeqqat, which stores it encrypted and adds it to each request itself. You can remove the connection in Zeqqat or in your Google Account at any time.",
  ],
  [
    "How fresh is the data?",
    "It's Search Console's own data, so it usually trails by two or three days, the same as in Search Console itself.",
  ],
  ["Which AIs work with it?", "Any AI that can add a remote MCP server: Claude, Claude Code, ChatGPT, Cursor, Gemini, Perplexity and others."],
];

export default function SearchConsoleMcpPage() {
  const c = appCatalog("search_console");
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "Search Console MCP server", path: "/i/mcp-servers/search-console" }])} />
      <p className="ip-kicker">MCP servers › Search Console</p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logos/search-console.svg" alt="" className="ip-title-logo" />
        <h1 className="ip-h1">Search Console MCP: ask your AI how you show up on Google</h1>
      </div>
      <p className="ip-lede">
        Connect Google Search Console to Claude, ChatGPT or Cursor through Zeqqat and ask which queries bring clicks, which pages Google
        hasn&apos;t indexed and why, or have it submit your sitemap after you publish.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect your AI</h2>
          <ConnectTabs mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "Search Console")} />
          <p className="ip-small">Your AI signs in to Zeqqat once and reaches every app you add.</p>
        </div>
        <div>
          <h2 className="ip-h2">2. Add Search Console</h2>
          <AddGoogle app="Search Console" />
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">3. Ask</h2>
        <Examples items={GSC_EXAMPLES} />
      </section>

      {c && (
        <section className="ip-section">
          <h2 className="ip-h2">Every Search Console tool, labeled</h2>
          <p className="ip-sub">
            Zeqqat gives your AI every endpoint of Google&apos;s Search Console API. Every tool has a kind, and each MCP URL decides which kinds,
            or which single tools, its agents get.
          </p>
          <AppKindTable
            c={c}
            app="Search Console"
            meaning={{
              read: "Reads search queries, pages, clicks and positions, URL inspection results, sites and sitemaps",
              create: "Adds a site to your Search Console",
              edit: "Submits a sitemap, which asks Google to crawl it",
              delete: "Removes a site or a sitemap",
            }}
          />
        </section>
      )}

      <section className="ip-section lp-faq">
        <h2 className="ip-h2">Questions</h2>
        <Faq items={FAQ} />
        <p className="ip-small">
          More in the docs: <Link href="/i/docs/get-started">Get started</Link> · <Link href="/i/docs/apps">Apps</Link> ·{" "}
          <Link href="/i/docs/permissions">Permissions</Link>
        </p>
      </section>

      <section className="ip-section ip-more">
        <h2>Read more</h2>
        <ul>
          <li>
            <Link href="/i/blog/ask-your-ai/search-console-pages-not-indexed-ask-claude">I asked Claude which of my pages Google has indexed</Link>
          </li>
        </ul>
      </section>

      <section className="ip-section ip-more">
        <h2>Other apps</h2>
        <ul>
          <li>
            <Link href="/i/mcp-servers/google-analytics">Google Analytics MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/umami">Umami MCP server: self-hosted analytics</Link>
          </li>
          <li>
            <Link href="/i/blog/mcp-gateways/search-console-mcp">Search Console MCP: the options compared</Link>
          </li>
          <li>
            <Link href="/i/mcp-gateway">How one connection works</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

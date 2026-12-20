import type { Metadata } from "next";
import Link from "next/link";
import { ConnectTabs } from "@/components/ipages/Connect";
import { AddGoogle, AppKindTable, Faq } from "@/components/ipages/AppSteps";
import { Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { GA_EXAMPLES } from "@/lib/app-ipages";
import { appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Google Analytics MCP server: GA4 reports in Claude | Zeqqat",
  absolute: true,
  description:
    "Connect Google Analytics 4 to Claude, ChatGPT or Cursor through Zeqqat. Ask for top pages, traffic sources and realtime visitors. Sign in with Google, read-only, nothing to install.",
  path: "/i/mcp-servers/google-analytics",
});

const MCP_URL = `${SITE_URL}/mcp`;

const FAQ: [string, string][] = [
  [
    "Doesn't Google have its own Google Analytics MCP server?",
    "Yes. Google's runs on your computer with Python and signs in with Google Cloud credentials you set up with gcloud. Zeqqat needs none of that: you sign in with Google once, it works from any AI that adds a remote MCP server, and it sits behind the same MCP URL as your other apps.",
  ],
  [
    "Can my AI change my Analytics settings?",
    "No. Zeqqat asks Google only for read-only access, so it can read reports and settings but can't change a property, a data stream or anything else. Google refuses any change.",
  ],
  [
    "Is it Google Analytics 4 only?",
    "Yes. It uses Google's Analytics Data API and Admin API, which work with GA4 properties. Universal Analytics stopped collecting data in 2023.",
  ],
  [
    "Does my AI see my Google account?",
    "No. Google gives the token to Zeqqat, which stores it encrypted and adds it to each request itself. Your AI signs in to Zeqqat instead, and you can remove the connection in Zeqqat or in your Google Account at any time.",
  ],
  [
    "Rather keep your analytics on your own server?",
    "Zeqqat also connects Umami, a self-hosted analytics app, and you ask it the same questions. See the Umami MCP page.",
  ],
  ["Which AIs work with it?", "Any AI that can add a remote MCP server: Claude, Claude Code, ChatGPT, Cursor, Gemini, Perplexity and others."],
];

export default function GoogleAnalyticsMcpPage() {
  const c = appCatalog("google_analytics");
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "Google Analytics MCP server", path: "/i/mcp-servers/google-analytics" }])} />
      <p className="ip-kicker">MCP servers › Google Analytics</p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logos/google-analytics.svg" alt="" className="ip-title-logo" />
        <h1 className="ip-h1">Google Analytics MCP: ask your AI about your traffic</h1>
      </div>
      <p className="ip-lede">
        Connect Google Analytics 4 to Claude, ChatGPT or Cursor through Zeqqat and ask which pages bring visitors, where they come from and what
        changed this week. You sign in with Google once and Zeqqat only reads.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect your AI</h2>
          <ConnectTabs mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "Google Analytics")} />
          <p className="ip-small">Your AI signs in to Zeqqat once and reaches every app you add.</p>
        </div>
        <div>
          <h2 className="ip-h2">2. Add Google Analytics</h2>
          <AddGoogle app="Google Analytics" />
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">3. Ask</h2>
        <Examples items={GA_EXAMPLES} />
      </section>

      {c && (
        <section className="ip-section">
          <h2 className="ip-h2">Every Google Analytics tool, labeled</h2>
          <p className="ip-sub">
            Zeqqat lists every endpoint of Google&apos;s Analytics Data and Admin APIs, each with a kind. Because Zeqqat signs in read-only,
            only the read tools work; Google refuses the rest.
          </p>
          <AppKindTable
            c={c}
            app="Google Analytics"
            meaning={{
              read: "Runs reports, realtime reports and funnels, and reads properties, streams and events",
              create: "Would add a property, a data stream or an export. Google refuses it on a read-only sign-in.",
              edit: "Would change a property's settings. Google refuses it on a read-only sign-in.",
              delete: "Would remove a property or a link. Google refuses it on a read-only sign-in.",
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
            <Link href="/i/blog/ask-your-ai/ga4-weekly-report-ask-claude">I asked Claude for my weekly GA4 report</Link>
          </li>
        </ul>
      </section>

      <section className="ip-section ip-more">
        <h2>Other apps</h2>
        <ul>
          <li>
            <Link href="/i/mcp-servers/search-console">Search Console MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/umami">Umami MCP server: self-hosted analytics</Link>
          </li>
          <li>
            <Link href="/i/blog/mcp-gateways/google-analytics-mcp">Google Analytics MCP: Google&apos;s server or Zeqqat?</Link>
          </li>
          <li>
            <Link href="/i/mcp-gateway">How one connection works</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

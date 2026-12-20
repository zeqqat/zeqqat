import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL, formatDate } from "@/lib/blog";
import { BUILT_IN, DIRECTORY_CHECKED, DIRECTORY_PATH, REQUESTABLE } from "@/lib/mcp-directory";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "MCP servers: which apps have one, and which you can reach through Zeqqat | Zeqqat",
  absolute: true,
  description: `The apps people most often look for an MCP server for: ${BUILT_IN.length} you can connect through Zeqqat today and ${REQUESTABLE.length} more, each with whether the app runs an official server and a link to its docs.`,
  path: DIRECTORY_PATH,
});

// The directory: what Zeqqat connects today, then what people search for
// most, by monthly searches. Data in lib/mcp-directory.ts.
export default function McpServersPage() {
  const byDemand = [...REQUESTABLE].sort((a, b) => b.searches - a.searches);
  const list = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "MCP servers",
    numberOfItems: BUILT_IN.length + REQUESTABLE.length,
    itemListElement: [...BUILT_IN, ...byDemand].map((a, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: `${a.name} MCP server`,
      url: `${SITE_URL}${DIRECTORY_PATH}/${a.slug}`,
    })),
  };
  return (
    <div className="bl-col">
      <JsonLd data={crumbs(SITE_URL, [{ name: "MCP servers", path: DIRECTORY_PATH }])} />
      <JsonLd data={list} />
      <p className="bl-kicker">MCP servers</p>
      <h1 className="bl-h1">MCP servers for the apps people use most</h1>
      <p className="bl-lede">
        An MCP server lets an AI like Claude, ChatGPT or Cursor use an app. Zeqqat is one connection from your AI to your apps. Below are the
        apps you can reach through it today, then the apps people search for most, with whether each one runs an official server.
      </p>
      <p className="bl-meta">
        Checked {formatDate(DIRECTORY_CHECKED)} · <Link href="/i/mcp-gateway">How Zeqqat works</Link>
      </p>

      <section className="bl-hub" id="on-zeqqat">
        <div className="bl-hub-head">
          <h2>On Zeqqat today</h2>
          <span className="bl-hub-all">{BUILT_IN.length}</span>
        </div>
        <p className="ip-small">Connect your AI once, add the app, and ask.</p>
        <ul className="gw-list">
          {BUILT_IN.map((b) => (
            <li key={b.slug} className="gw-row dir-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.logo} alt="" className="dir-logo" />
              <div>
                <Link href={`${DIRECTORY_PATH}/${b.slug}`} className="gw-name">
                  {b.name}
                </Link>
                <p>{b.line}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="bl-hub" id="requested">
        <div className="bl-hub-head">
          <h2>Most searched, not on Zeqqat yet</h2>
          <span className="bl-hub-all">{REQUESTABLE.length}</span>
        </div>
        <p className="ip-small">
          Sorted by how many people search Google for each one in the US each month. Open one to see its official server, if it has one, and
          to ask for it on Zeqqat.
        </p>
        <ul className="gw-list">
          {byDemand.map((a) => (
            <li key={a.slug} className="gw-row dir-row">
              {a.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.logo} alt="" className="dir-logo" />
              ) : (
                <span className="dir-logo dir-letter" aria-hidden="true">
                  {a.name[0]}
                </span>
              )}
              <div>
                <Link href={`${DIRECTORY_PATH}/${a.slug}`} className="gw-name">
                  {a.name}
                </Link>
                <p>
                  {a.category} · {a.official ? "Official server" : "No official server"} · {a.searches.toLocaleString("en-US")} searches a month
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="ip-section ip-more">
        <h2>Missing one?</h2>
        <p className="ip-small">
          Tell us on <a href="https://github.com/zeqqat/zeqqat/issues" rel="noopener">GitHub</a>. Looking for gateways instead of servers? See{" "}
          <Link href="/i/mcp-gateways">every MCP gateway</Link>.
        </p>
      </section>
    </div>
  );
}

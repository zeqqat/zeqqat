import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL, formatDate } from "@/lib/blog";
import { BUILT_IN, DIRECTORY_CHECKED, DIRECTORY_PATH, REQUESTABLE } from "@/lib/mcp-directory";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "MCP servers: on Zeqqat today, and other MCP servers and where to install them | Zeqqat",
  absolute: true,
  description: `${BUILT_IN.length} apps you can connect to your AI through Zeqqat today, and ${REQUESTABLE.length} other MCP servers with where to install each one, official or community.`,
  path: DIRECTORY_PATH,
});

// The directory: what Zeqqat connects today, then other MCP servers with
// where to install each one. Data in lib/mcp-directory.ts.
export default function McpServersPage() {
  const others = [...REQUESTABLE].sort((a, b) => a.name.localeCompare(b.name));
  const list = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "MCP servers",
    numberOfItems: BUILT_IN.length + REQUESTABLE.length,
    itemListElement: [...BUILT_IN, ...others].map((a, i) => ({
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
        apps you can reach through it today, then other MCP servers and where to install them.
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
          <h2>Other MCP servers</h2>
          <span className="bl-hub-all">{REQUESTABLE.length}</span>
        </div>
        <p className="ip-small">
          Other MCP servers and where to install them. Where an app has no official server, the link goes to a community one. Open an app
          to read more or to ask for it on Zeqqat.
        </p>
        <ul className="gw-list">
          {others.map((a) => (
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
                  {a.category} · {a.official ? "Official server" : "No official server yet, community one linked"}
                </p>
                <a href={a.install.href} className="gw-cmp" rel="noopener noreferrer" target="_blank">
                  Install →
                </a>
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

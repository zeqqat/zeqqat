import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL, formatDate } from "@/lib/blog";
import { GATEWAYS, GATEWAYS_CHECKED, GATEWAYS_PATH, GATEWAY_KINDS } from "@/lib/gateways";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: `Every MCP gateway: ${GATEWAYS.length} open source, hosted and enterprise MCP gateways | Zeqqat`,
  absolute: true,
  description: `A list of ${GATEWAYS.length} MCP gateways, from open source and self-hosted ones to hosted tool catalogs and enterprise gateways, each with one line on what it does and a link to its own site.`,
  path: GATEWAYS_PATH,
});

// Every MCP gateway we know of, grouped by kind. Comparisons with Zeqqat are
// linked where they exist; more come over time (lib/gateways.ts).
export default function GatewaysPage() {
  const list = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "MCP gateways",
    numberOfItems: GATEWAYS.length,
    itemListElement: GATEWAYS.map((g, i) => ({ "@type": "ListItem", position: i + 1, name: g.name, url: g.href })),
  };
  return (
    <div className="bl-col">
      <JsonLd data={crumbs(SITE_URL, [{ name: "MCP gateway", path: "/i/mcp-gateway" }, { name: "Every MCP gateway", path: GATEWAYS_PATH }])} />
      <JsonLd data={list} />
      <p className="bl-kicker">
        <Link href="/i/mcp-gateway">MCP gateway</Link> › Every MCP gateway
      </p>
      <h1 className="bl-h1">Every MCP gateway, in one list</h1>
      <p className="bl-lede">
        An MCP gateway gives your AI one address in front of many tools. There are now {GATEWAYS.length} of them listed here, from
        open source projects you run yourself to hosted catalogs and enterprise gateways. Each line says what it does and links to its
        own site, so you can check it yourself.
      </p>
      <p className="bl-meta">
        Checked {formatDate(GATEWAYS_CHECKED)} · New to gateways?{" "}
        <Link href="/i/blog/mcp-gateways/what-is-an-mcp-gateway">What an MCP gateway is</Link> ·{" "}
        <Link href="/i/blog/mcp-gateways/best-mcp-gateways">The best ones compared</Link>
      </p>
      {GATEWAY_KINDS.map((k) => {
        const mine = GATEWAYS.filter((g) => g.kind === k.kind);
        return (
          <section key={k.kind} className="bl-hub" id={k.kind}>
            <div className="bl-hub-head">
              <h2>{k.title}</h2>
              <span className="bl-hub-all">{mine.length}</span>
            </div>
            <p className="ip-small">{k.intro}</p>
            <ul className="gw-list">
              {mine.map((g) => (
                <li key={g.name} className="gw-row">
                  <a href={g.href} className="gw-name" rel="noopener noreferrer" target="_blank">
                    {g.name}
                  </a>
                  <p>{g.line}</p>
                  {g.compare && (
                    <Link href={g.compare} className="gw-cmp">
                      {g.name.split(" (")[0]} vs Zeqqat →
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <section className="ip-section ip-more">
        <h2>Missing one?</h2>
        <p className="ip-small">
          Tell us on <a href="https://github.com/zeqqat/zeqqat/issues" rel="noopener">GitHub</a> and we&apos;ll add it. To connect your AI
          to your own apps, start at the <Link href="/i/mcp-gateway">Zeqqat MCP gateway</Link> or read{" "}
          <Link href="/i/why-zeqqat">why Zeqqat</Link>.
        </p>
      </section>
    </div>
  );
}

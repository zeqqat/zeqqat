import type { Metadata } from "next";
import Link from "next/link";
import { ConnectTabs } from "@/components/ipages/Connect";
import { AddOpenSeo, Faq } from "@/components/ipages/AppSteps";
import { Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { OPENSEO_EXAMPLES } from "@/lib/app-ipages";
import { connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "OpenSEO MCP server: an open source Semrush and Ahrefs MCP | Zeqqat",
  absolute: true,
  description:
    "Connect OpenSEO to Claude, ChatGPT or Cursor through Zeqqat: Search Console, keyword research, rankings and site audits in one SEO MCP. Your key stays hidden.",
  path: "/i/mcp-servers/openseo",
});

const MCP_URL = `${SITE_URL}/mcp`;

const FAQ: [string, string][] = [
  [
    "What is OpenSEO?",
    "OpenSEO is an open source SEO tool, an alternative to Semrush and Ahrefs. You can self-host it or use its hosted version, and keyword and backlink data come from DataForSEO, paid as you use it.",
  ],
  [
    "Does OpenSEO have an MCP server?",
    "Yes. OpenSEO serves an MCP server at /mcp. Zeqqat signs in to it for you and passes its tools to your AI next to your other apps, behind one address.",
  ],
  [
    "Can I use it instead of a Semrush or Ahrefs MCP?",
    "For keyword research, rankings, backlinks and site audits, yes. Instead of a Semrush or Ahrefs plan, you pay DataForSEO for the data you use. Some OpenSEO tools spend those credits, and you can turn those off on any MCP URL.",
  ],
  [
    "Can my AI read Google Search Console through it?",
    "Yes, once you connect Google in OpenSEO. Your AI can then read clicks, impressions and positions per page and check whether a page is indexed.",
  ],
  [
    "Does my AI see my OpenSEO key?",
    "No. Zeqqat keeps the key, or your OpenSEO sign-in, encrypted and sends it with each call itself. Your AI signs in to Zeqqat instead.",
  ],
  [
    "What can my AI change in OpenSEO?",
    "Each tool gets a kind from OpenSEO's own description of it, then from its name. Tools that read data are read, and anything marked destructive is delete, which is off on a new MCP URL. You can turn single tools on or off per MCP URL.",
  ],
];

export default function OpenSeoMcpPage() {
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "OpenSEO MCP server", path: "/i/mcp-servers/openseo" }])} />
      <p className="ip-kicker">MCP servers › OpenSEO</p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logos/openseo.png" alt="" className="ip-title-logo" />
        <h1 className="ip-h1">OpenSEO MCP: your SEO data in Claude, ChatGPT and Cursor</h1>
      </div>
      <p className="ip-lede">
        OpenSEO is an open source alternative to Semrush and Ahrefs. Connect it through Zeqqat and ask your AI about Search Console clicks,
        keywords, rankings and site audits, from one SEO MCP that also reaches your other apps.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect your AI</h2>
          <ConnectTabs mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "OpenSEO")} />
          <p className="ip-small">Your AI signs in to Zeqqat once and reaches every app you add.</p>
        </div>
        <div>
          <h2 className="ip-h2">2. Add your OpenSEO</h2>
          <AddOpenSeo />
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">3. Ask</h2>
        <Examples items={OPENSEO_EXAMPLES} />
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">One SEO MCP instead of several</h2>
        <p className="ip-sub">
          People look for a Google Search Console MCP, a Semrush MCP, an Ahrefs MCP and a DataForSEO MCP, often all at once. OpenSEO puts
          Search Console, Google Analytics, keyword data, rankings, backlinks and site audits behind one MCP server, with DataForSEO as the
          data source.
        </p>
        <p className="ip-sub">
          Zeqqat adds what a single MCP server doesn&apos;t: your AI signs in once for every app, keys stay out of the AI, every call is
          labeled read, create, edit or delete, and Activity shows what each agent asked for and what came back.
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
            <Link href="/i/mcp-servers/umami">Umami MCP server: a self-hosted Google Analytics MCP</Link>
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

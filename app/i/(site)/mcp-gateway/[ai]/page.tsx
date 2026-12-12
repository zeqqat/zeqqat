import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AiChips, AiSteps, Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { AI_PAGES, DOKPLOY_EXAMPLES, aiPage, appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ ai: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return AI_PAGES.map((a) => ({ ai: a.slug }));
}

const MCP_URL = `${SITE_URL}/mcp`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ai = aiPage((await params).ai);
  if (!ai) return {};
  return pageMeta({
    title: `${ai.name} MCP gateway: connect ${ai.name} to your apps | Zeqqat`,
    absolute: true,
    description: `Connect ${ai.name} to your apps through one MCP URL. ${ai.name} never holds your API keys, only does what you allow, and every call is logged.`,
    path: `/i/mcp-gateway/${ai.slug}`,
  });
}

// One AI: how to connect it to zeqqat.com/mcp, what to ask it, what it
// can reach.
export default async function AiGatewayPage({ params }: Props) {
  const ai = aiPage((await params).ai);
  if (!ai) notFound();
  const dokploy = appCatalog("dokploy");
  return (
    <div className="ip-wide">
      <JsonLd
        data={crumbs(SITE_URL, [
          { name: "MCP gateway", path: "/i/mcp-gateway" },
          { name: `${ai.name} MCP gateway`, path: `/i/mcp-gateway/${ai.slug}` },
        ])}
      />
      <p className="ip-kicker">
        <Link href="/i/mcp-gateway">MCP gateway</Link> › {ai.name}
      </p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={ai.logo} alt="" className="ip-title-logo" />
        <h1 className="ip-h1">Zeqqat MCP gateway for {ai.name}</h1>
      </div>
      <p className="ip-lede">
        Connect {ai.name} to your apps once. It signs in through Zeqqat, never holds an API key, and can only do what you allow.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">Connect {ai.name}</h2>
          <AiSteps ai={ai} mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL)} />
        </div>
        <div>
          <h2 className="ip-h2">What {ai.name} can reach</h2>
          <Link href={`/i/mcp-servers/dokploy/${ai.slug}`} className="ip-appcard">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logos/dokploy-dark.svg" alt="" className="ip-tile-img" />
            <span>
              <b>Dokploy</b>
              <small>{dokploy ? `${dokploy.total} actions, delete off until you allow it` : "Your Dokploy"}</small>
            </span>
            <span className="ip-arrow">→</span>
          </Link>
          <p className="ip-small">
            {ai.name} sees your secrets only as handles like <code>{"{{zq_secret_...}}"}</code>. Zeqqat puts the real value in on the way to
            the app.
          </p>
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">Try these with {ai.name}</h2>
        <p className="ip-sub">Once your Dokploy is added. Copy one and send it.</p>
        <Examples items={DOKPLOY_EXAMPLES} />
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">Other AIs</h2>
        <AiChips href={(a) => `/i/mcp-gateway/${a.slug}`} except={ai.slug} />
      </section>
    </div>
  );
}

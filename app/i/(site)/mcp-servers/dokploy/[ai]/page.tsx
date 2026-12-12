import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddDokploy } from "@/components/ipages/DokploySteps";
import { AiChips, AiSteps, Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { AI_PAGES, DOKPLOY_EXAMPLES, aiPage, connectPrompt } from "@/lib/ipages";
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
    title: `Connect ${ai.name} to Dokploy (without your API key) | Zeqqat`,
    absolute: true,
    description: `Connect ${ai.name} to Dokploy through Zeqqat MCP gateway: deploy, read logs and fix apps by asking. ${ai.name} never sees your Dokploy key and deletes are off by default.`,
    path: `/i/mcp-servers/dokploy/${ai.slug}`,
  });
}

export default async function DokployAiPage({ params }: Props) {
  const ai = aiPage((await params).ai);
  if (!ai) notFound();
  return (
    <div className="ip-wide">
      <JsonLd
        data={crumbs(SITE_URL, [
          { name: "MCP servers", path: "/i/mcp-servers" },
          { name: "Dokploy MCP server", path: "/i/mcp-servers/dokploy" },
          { name: `Connect ${ai.name} to Dokploy`, path: `/i/mcp-servers/dokploy/${ai.slug}` },
        ])}
      />
      <p className="ip-kicker">
        <Link href="/i/mcp-servers">MCP servers</Link> › <Link href="/i/mcp-servers/dokploy">Dokploy</Link> › {ai.name}
      </p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={ai.logo} alt="" className="ip-title-logo" />
        <h1 className="ip-h1">Connect {ai.name} to Dokploy through Zeqqat MCP gateway</h1>
      </div>
      <p className="ip-lede">
        Deploy, read logs and fix your apps by asking {ai.name}. It never sees your Dokploy API key, and it can only use the tools you allow.
      </p>
      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect {ai.name}</h2>
          <AiSteps ai={ai} mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "Dokploy")} />
        </div>
        <div>
          <h2 className="ip-h2">2. Add your Dokploy</h2>
          <AddDokploy />
        </div>
      </section>
      <section className="ip-section">
        <h2 className="ip-h2">3. Ask {ai.name}</h2>
        <Examples items={DOKPLOY_EXAMPLES} />
      </section>
      <section className="ip-section">
        <h2 className="ip-h2">Other AIs with Dokploy</h2>
        <AiChips href={(a) => `/i/mcp-servers/dokploy/${a.slug}`} except={ai.slug} />
        <p className="ip-small">
          More on Dokploy and Zeqqat: <Link href="/i/mcp-servers/dokploy">Dokploy MCP server</Link> ·{" "}
          <Link href={`/i/mcp-gateway/${ai.slug}`}>{ai.name} MCP gateway</Link>
        </p>
      </section>
    </div>
  );
}

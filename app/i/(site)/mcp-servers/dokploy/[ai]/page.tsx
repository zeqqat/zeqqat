import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddDokploy, KindTable } from "@/components/ipages/DokploySteps";
import { AiChips, AiSteps, Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { AI_NOTES, AI_PAGES, DOKPLOY_EXAMPLES, aiPage, appCatalog, connectPrompt } from "@/lib/ipages";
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
    description: `Connect ${ai.name} to Dokploy through Zeqqat: deploy, read logs and fix apps by asking. Your Dokploy key stays hidden and deletes are off.`,
    path: `/i/mcp-servers/dokploy/${ai.slug}`,
  });
}

const faq = (ai: string): [string, string][] => [
  [`Does ${ai} see my Dokploy API key?`, `No. You give the key to Zeqqat, which stores it encrypted and adds it to each request itself. ${ai} signs in to Zeqqat instead.`],
  [`Can ${ai} delete my apps or databases?`, "Not unless you allow it. Delete is off on a new MCP URL. A blocked delete never reaches Dokploy and shows in Activity."],
  ["Does it work with a self-hosted Zeqqat?", "Yes. Use your own install's address followed by /mcp in place of zeqqat.com/mcp."],
  [`How do I see what ${ai} did?`, "Open Activity in Zeqqat. Each request shows the reason the agent gave, the tools it called and what came back."],
];

export default async function DokployAiPage({ params }: Props) {
  const ai = aiPage((await params).ai);
  if (!ai) notFound();
  const dokploy = appCatalog("dokploy");
  return (
    <div className="ip-wide">
      <JsonLd
        data={crumbs(SITE_URL, [
          { name: "Dokploy MCP server", path: "/i/mcp-servers/dokploy" },
          { name: `Connect ${ai.name} to Dokploy`, path: `/i/mcp-servers/dokploy/${ai.slug}` },
        ])}
      />
      <p className="ip-kicker">
        <Link href="/i/mcp-servers/dokploy">Dokploy</Link> › {ai.name}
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
      {dokploy && (
        <section className="ip-section">
          <h2 className="ip-h2">What {ai.name} can and can&apos;t do</h2>
          <p className="ip-sub">
            Zeqqat gives {ai.name} all of Dokploy&apos;s API, found by search. Every tool has a kind, and you choose which kinds, or which
            single tools, this agent gets.
          </p>
          <KindTable c={dokploy} />
          <p className="ip-small">
            Env vars, passwords and tokens reach {ai.name} as handles. It can move a value into an app&apos;s env without ever reading it.
          </p>
        </section>
      )}
      <section className="ip-section">
        <h2 className="ip-h2">Good to know about {ai.name}</h2>
        <ul className="ip-ol">
          {(AI_NOTES[ai.key] ?? []).map((n) => (
            <li key={n}>{n}</li>
          ))}
          <li>Signing in picks one MCP URL, so you can give {ai.name} different access from your other agents.</li>
        </ul>
      </section>
      <section className="ip-section lp-faq">
        <h2 className="ip-h2">Questions</h2>
        {faq(ai.name).map(([q, a]) => (
          <details key={q} className="lp-faq-item">
            <summary>{q}</summary>
            <div className="lp-faq-answer">
              <p>{a}</p>
            </div>
          </details>
        ))}
        <p className="ip-small">
          More in the docs: <Link href="/i/docs/get-started">Get started</Link> · <Link href="/i/docs/permissions">Permissions</Link> ·{" "}
          <Link href="/i/docs/secrets">Secrets</Link>
        </p>
      </section>
      <section className="ip-section">
        <h2 className="ip-h2">Other AIs with Dokploy</h2>
        <AiChips href={(a) => `/i/mcp-servers/dokploy/${a.slug}`} except={ai.slug} />
        <p className="ip-small">
          More on Dokploy and Zeqqat: <Link href="/i/mcp-servers/dokploy">Dokploy MCP server</Link> ·{" "}
          <Link href="/i/mcp-gateway">What an MCP gateway is</Link>
        </p>
      </section>
    </div>
  );
}

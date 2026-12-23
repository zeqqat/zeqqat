import type { Metadata } from "next";
import { LoopBrowser } from "../../components/loops/LoopBrowser";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { asPublic, cardsOf } from "../../lib/loops/pages";
import { listPublicLoops } from "../../lib/loops/store";
import { pageMeta } from "../../lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMeta({
  title: "Loops directory",
  description: "Public loops on Zeqqat: work your AI goes round again and again to move one number. Search them, copy one and run it on your own apps.",
  path: "/loops",
});

export default async function LoopsDirectoryPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const cards = (await cardsOf(await listPublicLoops())).map(asPublic);
  const { q } = await searchParams;
  return (
    <div className="zq">
      <SiteHeader />
      <main className="zq-body zq-lp-public">
        <h1 className="zq-h">
          Loops directory<span className="dot">.</span>
        </h1>
        <p className="zq-sub">Work your AI goes round again and again to move one number. Copy one and it runs on your own apps, under your own policies.</p>
        {cards.length === 0 ? <p className="zq-lp-none">No public loops yet.</p> : <LoopBrowser cards={cards} directory startQ={typeof q === "string" ? q : ""} />}
      </main>
      <SiteFooter />
    </div>
  );
}

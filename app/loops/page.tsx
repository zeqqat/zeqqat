import type { Metadata } from "next";
import { LoopCard } from "../../components/loops/LoopCard";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { asPublic, cardsOf } from "../../lib/loops/pages";
import { listPublicLoops } from "../../lib/loops/store";
import { pageMeta } from "../../lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMeta({
  title: "Shared loops",
  description: "Loops people share on Zeqqat: work your AI goes round again and again to move one number. Copy one and run it on your own apps.",
  path: "/loops",
});

export default async function SharedLoopsPage() {
  const cards = (await cardsOf(await listPublicLoops())).map(asPublic);
  return (
    <div className="zq">
      <SiteHeader />
      <main className="zq-body zq-lp-public">
        <h1 className="zq-h">
          Shared loops<span className="dot">.</span>
        </h1>
        <p className="zq-sub">Work your AI goes round again and again to move one number. Copy one and it runs on your own apps, under your own policies.</p>
        {cards.length === 0 && <p className="zq-lp-none">Nobody has shared a loop yet.</p>}
        <div className="zq-lp-list">
          {cards.map((c) => (
            <LoopCard key={c.id} l={c} href={c.publicPath} shared />
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

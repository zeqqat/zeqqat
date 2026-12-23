import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { LoopCard } from "../../../../components/loops/LoopCard";
import { LoopMap } from "../../../../components/loops/LoopMap";
import { LoopFacts } from "../../../../components/loops/LoopPage";
import { SiteFooter, SiteHeader } from "../../../../components/SiteChrome";
import { copyLoopAction } from "../../../../lib/actions/loops";
import { publicUrl } from "../../../../lib/env";
import { shareable } from "../../../../lib/loops/definition";
import { asPublic, cardsOf } from "../../../../lib/loops/pages";
import { copyIn, getLoopBySlug, loopPath, loopRef, publicLoopPath } from "../../../../lib/loops/store";
import { NOINDEX, pageMeta } from "../../../../lib/seo";
import { getServerSession } from "../../../../lib/session";
import { getUserAccount, listUserAccounts } from "../../../../lib/workspace";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ ns: string; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const find = cache(getLoopBySlug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { ns, slug } = await params;
  const l = await find(ns, slug);
  // A private loop's title is not for whoever tries its address.
  if (!l || l.visibility !== "public") return { title: "Loop", robots: NOINDEX };
  const meta = pageMeta({
    title: `${l.name} by @${l.owner.slug}`,
    description: (l.description || `A Zeqqat loop that moves one number: ${l.def.kpi.name}.`).slice(0, 160),
    path: publicLoopPath(l.owner.slug, l.slug),
  });
  // A copy says the same as the loop it came from.
  return l.copiedFromName ? { ...meta, robots: NOINDEX } : meta;
}

// A public loop. Anyone can read all of it, copy it and run it. The same
// address is in the prompt people paste, so someone from the loop's own
// account who opens it while it is private goes to their page instead.
export default async function PublicLoopPage({ params, searchParams }: Props) {
  const { ns, slug } = await params;
  const l = await find(ns, slug);
  const session = await getServerSession();
  const accounts = session?.user ? await listUserAccounts(session.user.id) : [];
  const own = !!l && accounts.some((a) => a.organizationId === l.organizationId);
  if (!l || (l.visibility !== "public" && !own)) notFound();
  if (l.visibility !== "public") redirect(loopPath(l.owner.slug, l.slug));
  if (l.owner.slug !== ns) redirect(publicLoopPath(l.owner.slug, l.slug));

  const card = asPublic((await cardsOf([l]))[0]);
  const def = shareable(l.def);
  const acct = session?.user ? await getUserAccount(session.user.id) : null;
  const have = acct && !own ? await copyIn(acct.organizationId, l.id) : null;
  const error = (await searchParams).error === "no_access";
  let origin = "https://zeqqat.com";
  try {
    origin = publicUrl().replace(/\/+$/, "");
  } catch {
    // Not configured yet: the product's own address still reads right.
  }

  return (
    <div className="zq">
      <SiteHeader />
      <main className="zq-body zq-lp-public">
        {error && <p className="zq-form-err">You can look at that account&rsquo;s loops but not add to them. Switch to one you own.</p>}
        <LoopCard l={card} heading shared />
        <div className="zq-lp-copy">
          {own ? (
            <a className="zq-action zq-action-primary" href={loopPath(l.owner.slug, l.slug)}>
              Open your loop
            </a>
          ) : have ? (
            <a className="zq-action zq-action-primary" href={loopPath(acct!.organizationSlug, have.slug)}>
              Open your copy
            </a>
          ) : session?.user ? (
            <form action={copyLoopAction}>
              <input type="hidden" name="loop_id" value={l.id} />
              <button type="submit" className="zq-action zq-action-primary">
                Copy this loop
              </button>
            </form>
          ) : (
            <a className="zq-action zq-action-primary" href={`/signin?next=${encodeURIComponent(publicLoopPath(l.owner.slug, l.slug))}`}>
              Sign in to copy this loop
            </a>
          )}
          <p>The copy is yours, and runs on your own apps under your own policies. If {l.owner.name} changes the loop later, you choose whether to take it.</p>
        </div>
        <div className="zq-lp-parts">
          <LoopMap def={def} kind={l.kind as "growth"} lap={null} kpi={card.kpi} />
          <LoopFacts def={def} kind={l.kind} />
          <section className="zq-lp-box">
            <h3>What you need</h3>
            <p>
              {card.apps.length ? `${card.apps.map((a) => a.name).join(", ")}, connected to your Zeqqat.` : "No apps to connect."}
              {Object.keys(def.vars ?? {}).length > 0 && ` Your AI asks you for: ${Object.keys(def.vars!).map((k) => def.varsAbout?.[k] ?? k).join("; ")}.`}
            </p>
          </section>
          <section className="zq-lp-box">
            <h3>For AI agents</h3>
            <p>
              If zeqqat_loop is in your tools, call it with action &ldquo;open&rdquo; and loop &ldquo;{loopRef(l.owner.slug, l.slug)}&rdquo;. If it isn&rsquo;t, ask the user to connect Zeqqat first: the MCP server is {origin}/mcp.
            </p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

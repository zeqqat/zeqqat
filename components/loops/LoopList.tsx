import { KIND_TEXT, LOOP_KINDS } from "../../lib/loops/definition";
import { cardsOf, loopRights } from "../../lib/loops/pages";
import { listLoops } from "../../lib/loops/store";
import { CountHead } from "../AccountPages";
import { WhatIsThis } from "../WhatIsThis";
import { LoopCard } from "./LoopCard";
import { loopScope } from "./LoopPage";

// The account's loops. The same cards in a workspace: a loop belongs to the
// account, and runs through whichever MCP URL its AI is on.
export async function LoopList({ scope, query }: { scope: "account" | "workspace"; query: Record<string, string | string[] | undefined> }) {
  const { user, acct, base } = await loopScope(scope);
  const [loops, rights] = await Promise.all([listLoops(acct.organizationId), loopRights(user.id, acct)]);
  const all = await cardsOf(loops, acct.organizationId);
  const wanted = typeof query.show === "string" ? query.show : "";
  const waiting = loops.filter((l) => l.needsYou).map((l) => l.id);
  const shown = wanted === "needs" ? all.filter((c) => waiting.includes(c.id)) : LOOP_KINDS.some((k) => k === wanted) ? all.filter((c) => c.kind === wanted) : all;
  const filters = [["", "All"], ...(waiting.length ? [["needs", `Needs you (${waiting.length})`]] : []), ...LOOP_KINDS.filter((k) => all.some((c) => c.kind === k)).map((k) => [k, KIND_TEXT[k].label.replace(" loop", "")])];
  return (
    <div className="zq-lp-col">
      <CountHead n={all.length} one="loop" many="loops">
        <span className="zq-lp-headacts">
          <a className="zq-textlink" href="/loops">
            Shared loops
          </a>
          {rights.edit && (
            <a className="zq-action" href={`${base}/new`}>
              + New loop
            </a>
          )}
        </span>
      </CountHead>
      <WhatIsThis open={query.what === "1"}>
        A loop is work your AI goes round again and again to move one number, its KPI. Zeqqat runs the fixed steps itself, your AI does the ones that need thinking, and each trip round (a lap) leaves lessons for the next.
        <br />
        <br />
        {LOOP_KINDS.map((k) => (
          <span key={k} className="zq-lp-kindline">
            <b>{KIND_TEXT[k].label}:</b> {KIND_TEXT[k].about}
          </span>
        ))}
      </WhatIsThis>
      {all.length > 3 && filters.length > 2 && (
        <nav className="zq-lp-filters" aria-label="Show">
          {filters.map(([k, label]) => (
            <a key={k} href={k ? `?show=${k}` : base} className={wanted === k ? "is-on" : undefined} aria-current={wanted === k ? "true" : undefined}>
              {label}
            </a>
          ))}
        </nav>
      )}
      {all.length === 0 && (
        <p className="zq-lp-none">
          No loops yet. {rights.edit ? "Make one with your AI, or copy a shared one." : "Someone who can change this account can make one."}
        </p>
      )}
      <div className="zq-lp-list">
        {shown.map((c) => (
          <LoopCard key={c.id} l={c} href={`${base}/${c.slug}`} base={base} rights={rights} />
        ))}
      </div>
    </div>
  );
}

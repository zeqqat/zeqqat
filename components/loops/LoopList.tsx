import { KIND_TEXT, LOOP_KINDS } from "../../lib/loops/definition";
import { LOOP_GROUPS, NO_PICKS, type LoopPicks } from "../../lib/loops/find";
import { cardsOf, inWorkspaces, loopRights } from "../../lib/loops/pages";
import { listLoops } from "../../lib/loops/store";
import { listUserWorkspaces } from "../../lib/workspace";
import { CountHead } from "../AccountPages";
import { InfoBubble } from "../activity/InfoBubble";
import { LoopBrowser } from "./LoopBrowser";
import { loopScope } from "./LoopPage";

// A workspace's loops, or all of the account's, each saying which workspace
// it belongs to.
export async function LoopList({ scope, query }: { scope: "account" | "workspace"; query: Record<string, string | string[] | undefined> }) {
  const { user, acct, ws, base } = await loopScope(scope);
  const [loops, rights] = await Promise.all([listLoops(acct.organizationId, ws?.workspaceId), loopRights(user.id, acct)]);
  const cards = await cardsOf(loops, acct.organizationId);
  const all = ws ? cards : inWorkspaces(cards, loops, await listUserWorkspaces(user.id));
  const text = (k: string) => (typeof query[k] === "string" ? query[k] : "");
  const picks: LoopPicks = { ...NO_PICKS };
  for (const [g] of LOOP_GROUPS) picks[g] = text(g).split(",").filter(Boolean);
  return (
    <div className="zq-lp-col">
      <CountHead
        n={all.length}
        one="loop"
        many="loops"
        info={
          <InfoBubble title="Loops" inline>
            Work your AI goes round again and again to move one number, its KPI. Zeqqat runs the fixed steps itself, your AI does the ones that need thinking, and each trip round (a lap) leaves lessons for the next.
            {LOOP_KINDS.map((k) => (
              <span key={k} className="zq-lp-kindline">
                <b>{KIND_TEXT[k].label}</b> {KIND_TEXT[k].about}
              </span>
            ))}
          </InfoBubble>
        }
      >
        <span className="zq-lp-headacts">
          <a className="zq-textlink" href="/loops">
            Loops directory
          </a>
          {rights.edit && (
            <a className="zq-action" href={`${base}/new`}>
              + New loop
            </a>
          )}
        </span>
      </CountHead>
      {all.length === 0 ? (
        <p className="zq-lp-none">
          No loops {ws ? "in this workspace " : ""}yet. {rights.edit ? "Make one with your AI, or copy one from the loops directory." : "Someone who can change this account can make one."}
        </p>
      ) : (
        <LoopBrowser cards={all} base={base} rights={rights} startQ={text("q")} startPicks={picks} />
      )}
    </div>
  );
}

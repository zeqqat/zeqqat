"use client";

import { useEffect, useState } from "react";
import { isLookup, REPLAYS, type ReplayCall } from "../../lib/demo-replays";
import { runToolName } from "../../lib/tool-names";

// "What Zeqqat does": the general page's replays (lib/demo-replays.ts)
// as tabs that play by themselves, the agent's chat beside Zeqqat's log.
// Every step of every replay is in the HTML from the start, so search
// engines read all of it; the playing just reveals it. Below 760px the two
// sides share one panel that switches to Zeqqat's log while a call runs.
//
// The demo never changes height, so the page below it never moves: every
// tab's pane sits in the same grid cell (the tallest sets the height), and
// the Claude side keeps room for steps not reached yet. Zeqqat's side grows
// as calls run but adds nothing to the height (ip-demo-col), and is cut
// off at the Claude side's height if it ever gets longer.

type Item =
  | { t: "ask"; text: string }
  | { t: "look"; text: string }
  | { t: "call"; call: ReplayCall }
  | { t: "ans"; text: string }
  | { t: "log"; text: string };

const STEP = 3; // half-seconds per item
const HOLD = 16; // half-seconds after the last one

function itemsOf(i: number): Item[] {
  const out: Item[] = [];
  for (const turn of REPLAYS[i].turns) {
    out.push({ t: "ask", text: turn.ask });
    for (const s of turn.steps) out.push(isLookup(s) ? { t: "look", text: s.search } : { t: "call", call: s });
    for (const a of turn.answer) out.push(a.startsWith("> ") ? { t: "log", text: a.slice(2) } : { t: "ans", text: a.replace(/`/g, "") });
  }
  return out;
}

const ALL = REPLAYS.map((_, i) => itemsOf(i));
const LEN = ALL.map((items) => items.length * STEP + HOLD);

export function ReplayDemo() {
  const [t, setT] = useState(0);
  const [start, setStart] = useState({ at: 0, tab: 0 });
  const [narrow, setNarrow] = useState(false);
  const [view, setView] = useState<{ v: "agent" | "zeqqat"; at: number } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setT((n) => n + 1), 500);
    const mq = window.matchMedia("(max-width: 760px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => {
      clearInterval(timer);
      mq.removeEventListener("change", on);
    };
  }, []);

  let cur = start.tab;
  let local = t - start.at;
  while (local >= LEN[cur]) {
    local -= LEN[cur];
    cur = (cur + 1) % REPLAYS.length;
  }
  const shown = Math.floor(local / STEP);
  const now = ALL[cur][Math.min(shown, ALL[cur].length - 1)];
  const auto = now?.t === "call" ? "zeqqat" : "agent";
  const v = view && t - view.at < 12 ? view.v : auto;

  return (
    <div className="ip-demo">
      <div role="tablist" className="ip-demo-tabs">
        {REPLAYS.map((r, i) => (
          <button
            key={r.slug}
            type="button"
            role="tab"
            aria-selected={i === cur}
            className="ip-demo-tab"
            onClick={() => {
              setStart({ at: t, tab: i });
              setView(null);
            }}
          >
            {r.ask}
            <span className="ip-demo-bar" style={{ width: i === cur ? `${Math.min(100, Math.round((local / LEN[i]) * 100))}%` : 0 }} />
          </button>
        ))}
      </div>
      <div className="ip-demo-panes">
      {REPLAYS.map((r, i) => {
        const on = i === cur;
        const vis = (idx: number) => !on || idx <= shown;
        const items = ALL[i];
        return (
          <div key={r.slug} role="tabpanel" className="ip-demo-pane" data-narrow={narrow || undefined} data-off={!on || undefined} aria-hidden={!on || undefined}>
            {narrow && (
              <div className="ip-demo-switch" role="tablist" aria-label="View">
                <button type="button" role="tab" aria-selected={v === "agent"} onClick={() => setView({ v: "agent", at: t })}>
                  What your AI shows
                </button>
                <button type="button" role="tab" aria-selected={v === "zeqqat"} onClick={() => setView({ v: "zeqqat", at: t })}>
                  What Zeqqat logs
                </button>
              </div>
            )}
            <section className="ip-demo-side" data-off={(narrow && on && v !== "agent") || undefined} aria-label="In your AI">
              <header className="ip-demo-head">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logos/claude.svg" alt="" />
                <span>Claude</span>
              </header>
              <div className="ip-demo-chat">
                {items.map((it, idx) => (
                  <div key={idx} className="ip-demo-item" data-shown={vis(idx) || undefined}>
                    {it.t === "ask" && <p className="ip-demo-you">{it.text}</p>}
                    {it.t === "look" && <p className="ip-demo-look">Searched Zeqqat&apos;s tools: &ldquo;{it.text}&rdquo;</p>}
                    {it.t === "call" && (
                      <p className="ip-demo-call" data-blocked={it.call.outcome === "blocked" || undefined}>
                        <span>{runToolName(it.call.kind)}</span> {it.call.tool}
                        {it.call.outcome === "blocked" && <b> Blocked</b>}
                      </p>
                    )}
                    {it.t === "ans" && <p className="ip-demo-ans">{it.text}</p>}
                    {it.t === "log" && <pre className="ip-demo-pre">{it.text}</pre>}
                  </div>
                ))}
              </div>
            </section>
            <div className="ip-demo-col">
            <section className="ip-demo-side" data-off={(narrow && on && v !== "zeqqat") || undefined} aria-label="In Zeqqat">
              <header className="ip-demo-head">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/zeqqat-square.svg" alt="" />
                <span>Zeqqat · Activity</span>
              </header>
              {items.map((it, idx) =>
                it.t === "call" ? (
                  <div key={idx} className="ip-demo-row ip-demo-item" data-shown={vis(idx) || undefined}>
                    <div className="ip-demo-row-top">
                      <b className="ip-mono">{it.call.tool}</b>
                      <span className={`ip-kind ip-kind-${it.call.kind}`}>{it.call.kind}</span>
                      <span className={it.call.outcome === "ok" ? "ip-ok" : "ip-blocked"}>{it.call.outcome === "ok" ? "OK" : "Blocked"}</span>
                      <span className="ip-ms">{it.call.ms} ms</span>
                    </div>
                    <p>
                      <span className="ip-demo-app">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={it.call.app.logo} alt="" />
                        {it.call.app.name}
                      </span>{" "}
                      · {it.call.summary}
                    </p>
                    {it.call.hidden ? (
                      <p className="ip-hidden">
                        {it.call.hidden} {it.call.hidden > 1 ? "secrets" : "secret"} hidden, sent to the AI as handles
                      </p>
                    ) : null}
                  </div>
                ) : null,
              )}
            </section>
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}

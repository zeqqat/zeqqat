"use client";

import { useEffect, useRef, useState } from "react";
import { findLoops, LOOP_GROUPS, loopChoices, NO_PICKS, type LoopGroup, type LoopPicks } from "../../lib/loops/find";
import type { LoopCardData } from "../../lib/loops/pages";
import { LoopCard, type CardRights } from "./LoopCard";

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {children}
  </svg>
);
const TICK = (
  <Svg>
    <path d="M5 12l5 5L20 7" />
  </Svg>
);

// The loops with a search bar over them, and, on an account's own lists, the
// filter icon to its right. It all runs in the browser: the whole list is
// here, and lists are short. The search and picks stay in the address, so a
// reload or a shared link shows the same loops.
export function LoopBrowser({
  cards,
  base,
  rights,
  directory,
  startQ = "",
  startPicks = NO_PICKS,
}: {
  cards: LoopCardData[];
  // The list's own address, on an account's or a workspace's pages.
  base?: string;
  rights?: CardRights;
  // The public list: search only.
  directory?: boolean;
  startQ?: string;
  startPicks?: LoopPicks;
}) {
  const [q, setQ] = useState(startQ);
  const [picks, setPicks] = useState(startPicks);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const put = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
    put("q", q.trim());
    for (const [g] of LOOP_GROUPS) put(g, picks[g].join(","));
    const s = p.toString();
    if (s !== window.location.search.slice(1)) window.history.replaceState(null, "", window.location.pathname + (s ? `?${s}` : ""));
  }, [q, picks]);

  const choices = loopChoices(cards);
  const groups = directory ? [] : LOOP_GROUPS.filter(([g]) => choices[g].length > 0);
  const chosen = groups.flatMap(([g]) => choices[g].filter(([v]) => picks[g].includes(v)).map(([v, label]) => ({ g, v, label })));
  const toggle = (g: LoopGroup, v: string) => setPicks((p) => ({ ...p, [g]: p[g].includes(v) ? p[g].filter((x) => x !== v) : [...p[g], v] }));
  const shown = findLoops(cards, q, directory ? NO_PICKS : picks);

  return (
    <>
      <div className="zq-lp-find">
        <div className="zq-in-sr">
          <input className="zq-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search loops" aria-label="Search loops" autoComplete="off" />
          {groups.length > 0 && (
            <div className="zq-ip-filter" ref={box}>
              <button type="button" className={`zq-ip-filter-b${chosen.length ? " is-on" : ""}`} aria-label="Filter" aria-expanded={open} title="Filter" onClick={() => setOpen((v) => !v)}>
                <Svg>
                  <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
                  <circle cx="16" cy="7" r="2" />
                  <circle cx="10" cy="17" r="2" />
                </Svg>
              </button>
              {open && (
                <div className="zq-ip-filter-m" role="dialog" aria-label="Filter">
                  {groups.map(([g, title]) => (
                    <div className="zq-ip-fg" key={g} role="group" aria-label={title}>
                      <div className="zq-ip-fg-h" style={{ cursor: "default" }}>
                        <span>{title}</span>
                      </div>
                      <div className="zq-ip-fg-opts">
                        {choices[g].map(([v, label]) => {
                          const on = picks[g].includes(v);
                          return (
                            <button type="button" key={v} className={`zq-ip-opt${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => toggle(g, v)}>
                              {on && <span className="zq-ip-opt-tick">{TICK}</span>}
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        {chosen.length > 0 && (
          <div className="zq-in-cf">
            {chosen.map(({ g, v, label }) => (
              <span className="zq-ip-fpill" key={`${g}:${v}`}>
                {label}
                <button type="button" aria-label={`Remove ${label}`} onClick={() => toggle(g, v)}>
                  <Svg>
                    <path d="M6 6l12 12M18 6L6 18" />
                  </Svg>
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="zq-lp-none" role="status">
          No loop matches.{" "}
          <button
            type="button"
            className="zq-textlink"
            onClick={() => {
              setQ("");
              setPicks(NO_PICKS);
            }}
          >
            Show all
          </button>
        </p>
      ) : (
        <div className="zq-lp-list">
          {shown.map((c) => (
            <LoopCard key={c.id} l={c} href={directory ? c.publicPath : `${base}/${c.slug}`} base={base} rights={rights} shared={directory} />
          ))}
        </div>
      )}
    </>
  );
}

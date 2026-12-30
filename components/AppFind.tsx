"use client";

import { useEffect, useRef, useState } from "react";
import { findApps, tagChoices, type FindableApp } from "../lib/app-find";
import type { AppTag } from "../lib/app-presets";

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {children}
  </svg>
);

// Search and tags for a list of apps, on "Add an app" and on the connected
// apps: a search bar with the filter icon to its right and the picked tags
// under it, as on the Loops lists. It all runs in the browser, and both stay
// in the address, so a reload or a shared link shows the same apps.
export function useAppFind<T extends FindableApp>(apps: T[], startQ: string, startTags: AppTag[]) {
  const [q, setQ] = useState(startQ);
  const [tags, setTags] = useState(startTags);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const put = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
    put("q", q.trim());
    put("tag", tags.join(","));
    const s = p.toString();
    if (s !== new URLSearchParams(window.location.search).toString()) window.history.replaceState(null, "", window.location.pathname + (s ? `?${s}` : ""));
  }, [q, tags]);

  const clear = () => {
    setQ("");
    setTags([]);
  };
  return { shown: findApps(apps, q, tags), clear, bar: <AppFind q={q} onQ={setQ} tags={tags} onTags={setTags} choices={tagChoices(apps)} /> };
}

function AppFind({ q, onQ, tags, onTags, choices }: { q: string; onQ: (q: string) => void; tags: AppTag[]; onTags: (t: AppTag[]) => void; choices: AppTag[] }) {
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

  const toggle = (t: AppTag) => onTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);

  return (
    <div className="zq-af">
      <div className="zq-in-sr">
        <input className="zq-input" type="search" value={q} onChange={(e) => onQ(e.target.value)} placeholder="Search apps" aria-label="Search apps" autoComplete="off" />
        {choices.length > 0 && (
          <div className="zq-ip-filter" ref={box}>
            <button type="button" className={`zq-ip-filter-b${tags.length ? " is-on" : ""}`} aria-label="Filter" aria-expanded={open} title="Filter" onClick={() => setOpen((v) => !v)}>
              <Svg>
                <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
                <circle cx="16" cy="7" r="2" />
                <circle cx="10" cy="17" r="2" />
              </Svg>
            </button>
            {open && (
              <div className="zq-ip-filter-m" role="dialog" aria-label="Filter">
                <div className="zq-ip-fg" role="group" aria-label="Tags">
                  <div className="zq-ip-fg-h" style={{ cursor: "default" }}>
                    <span>Tags</span>
                  </div>
                  <div className="zq-ip-fg-opts">
                    {choices.map((t) => {
                      const on = tags.includes(t);
                      return (
                        <button type="button" key={t} className={`zq-ip-opt${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => toggle(t)}>
                          {on && (
                            <span className="zq-ip-opt-tick">
                              <Svg>
                                <path d="M5 12l5 5L20 7" />
                              </Svg>
                            </span>
                          )}
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {tags.length > 0 && (
        <div className="zq-in-cf">
          {tags.map((t) => (
            <span className="zq-ip-fpill" key={t}>
              {t}
              <button type="button" aria-label={`Remove ${t}`} onClick={() => toggle(t)}>
                <Svg>
                  <path d="M6 6l12 12M18 6L6 18" />
                </Svg>
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function NoAppMatches({ onClear }: { onClear: () => void }) {
  return (
    <p className="zq-af-none" role="status">
      No app matches.{" "}
      <button type="button" className="zq-textlink" onClick={onClear}>
        Show all
      </button>
    </p>
  );
}

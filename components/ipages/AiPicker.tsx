"use client";

import { useSyncExternalStore, type ReactNode } from "react";

// "Connect your AI" on /i/mcp-gateway: pick an AI, see its steps under it.
// The address holds the choice (#chatgpt), so a logo anywhere on the site can
// open one AI's steps. Every AI's steps are in the page, only one is shown.
// The panels are drawn on the server (AiSteps) and passed in.

export type AiChoice = { slug: string; name: string; logo: string; panel: ReactNode };

const subscribe = (on: () => void) => {
  window.addEventListener("hashchange", on);
  return () => window.removeEventListener("hashchange", on);
};

export function AiPicker({ ais }: { ais: AiChoice[] }) {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => "",
  );
  const current = ais.some((a) => a.slug === hash) ? hash : ais[0]?.slug;

  function pick(slug: string) {
    // Replaced, not pushed: Back leaves the page instead of undoing picks.
    window.history.replaceState(window.history.state, "", `#${slug}`);
    window.dispatchEvent(new Event("hashchange"));
  }

  return (
    <div className="ai-pick">
      <div role="tablist" aria-label="Your AI" className="ip-chips">
        {ais.map((a, i) => (
          <button
            key={a.slug}
            type="button"
            role="tab"
            id={a.slug}
            aria-selected={a.slug === current}
            aria-controls={`${a.slug}-steps`}
            tabIndex={a.slug === current ? 0 : -1}
            className="ip-chip"
            onClick={() => pick(a.slug)}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const next = ais[(i + step + ais.length) % ais.length].slug;
              pick(next);
              document.getElementById(next)?.focus();
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.logo} alt="" />
            {a.name}
          </button>
        ))}
      </div>
      {ais.map((a) => (
        <div key={a.slug} role="tabpanel" id={`${a.slug}-steps`} aria-labelledby={a.slug} hidden={a.slug !== current}>
          {a.panel}
        </div>
      ))}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { BalancePill as Pill } from "../lib/paid/pill";

// The balance at the right of the top bar, on every page. The whole pill
// opens the Balance page, where money is added. What it says is decided in
// lib/paid/pill.ts. While a payment is on its way it looks again every few
// seconds, so the new balance shows by itself.
export function BalancePill({ pill, href }: { pill: Pill; href: string }) {
  const router = useRouter();
  const adding = pill.tone === "adding";
  useEffect(() => {
    if (!adding) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5_000);
    return () => clearInterval(timer);
  }, [adding, router]);

  return (
    <a href={href} className={`zq-bal is-${pill.tone}`} aria-label={pill.label} title={pill.label}>
      {adding && <span className="zq-wait-dot" aria-hidden="true" />}
      {pill.text ?? (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h14a1 1 0 0 1 1 1v3M3 6v12a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3M21 12h-4a2 2 0 0 0 0 4h4z" />
        </svg>
      )}
      {pill.text && pill.canAdd && !adding && (
        <svg className="zq-bal-add" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 6v12M6 12h12" />
        </svg>
      )}
    </a>
  );
}

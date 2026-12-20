"use client";

import { useSyncExternalStore } from "react";
import { track } from "../../lib/track";

// "Request this integration" on a directory page (lib/mcp-directory.ts).
// A click sends `integration_request` to Umami with the app's slug; "Remove
// my request" sends `integration_request_removed`. The browser remembers the
// request so a reload shows it, and nothing else is stored.
const key = (slug: string) => `zq-request:${slug}`;
const CHANGED = "zq-request-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

function isRequested(slug: string): boolean {
  try {
    return window.localStorage.getItem(key(slug)) === "1";
  } catch {
    return false;
  }
}

export function RequestIntegration({ slug, name }: { slug: string; name: string }) {
  const requested = useSyncExternalStore(
    subscribe,
    () => isRequested(slug),
    () => false,
  );

  const set = (on: boolean) => {
    try {
      if (on) window.localStorage.setItem(key(slug), "1");
      else window.localStorage.removeItem(key(slug));
    } catch {}
    window.dispatchEvent(new Event(CHANGED));
    track(on ? "integration_request" : "integration_request_removed", { app: slug });
  };

  if (requested) {
    return (
      <div className="dir-req" aria-live="polite">
        <p className="dir-req-done">Requested. Thanks, every request counts toward what gets built next.</p>
        <button type="button" className="ip-textbtn" onClick={() => set(false)}>
          Remove my request
        </button>
      </div>
    );
  }
  return (
    <div className="dir-req" aria-live="polite">
      <button type="button" className="ip-btn" onClick={() => set(true)}>
        Request {name}
      </button>
    </div>
  );
}

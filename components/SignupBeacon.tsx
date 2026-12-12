"use client";

import { useEffect } from "react";
import { markSignupReported } from "../lib/actions/signup-report";

// Where a visitor first came from, so a sign-up can be counted by source
// (google.com, chatgpt.com, github.com, direct...), by campaign and by the
// page they first landed on. Kept in this browser's localStorage for 30
// days: never a cookie, and sent nowhere except with the "signup" event to
// zeqqat.com's own Umami. localStorage rather than sessionStorage because
// the usual way in is "give this to your AI": the person copies the prompt
// here, and their AI opens the sign-in in a new tab, which a tab's
// sessionStorage would not reach.
const KEY = "zq_first_touch";
// The AI app that last opened Zeqqat's sign-in (/oauth/authorize) in this
// browser, by the host the authorize page shows, e.g. "claude.ai".
const AI_KEY = "zq_ai_client";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

type FirstTouch = { source: string; landing: string; campaign?: string; at: number };

type Umami = { track: (event: string, data?: Record<string, string>) => Promise<unknown> | void };

function readFirstTouch(): FirstTouch | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const first = JSON.parse(raw) as FirstTouch;
    if (typeof first.at !== "number" || Date.now() - first.at > TTL_MS) return null;
    return first;
  } catch {
    return null;
  }
}

function rememberFirstTouch(): void {
  try {
    if (readFirstTouch()) return;
    const params = new URLSearchParams(location.search);
    let source = params.get("utm_source") || params.get("ref") || "";
    if (!source && document.referrer) {
      try {
        const host = new URL(document.referrer).hostname.replace(/^www\./, "");
        if (host !== location.hostname.replace(/^www\./, "")) source = host;
      } catch {}
    }
    const first: FirstTouch = { source: (source || "direct").slice(0, 100), landing: location.pathname.slice(0, 200), at: Date.now() };
    const campaign = params.get("utm_campaign");
    if (campaign) first.campaign = campaign.slice(0, 100);
    localStorage.setItem(KEY, JSON.stringify(first));
  } catch {}
}

/** The signup event's properties, built from what this browser remembers. */
function signupData(): Record<string, string> {
  const first = readFirstTouch();
  const data: Record<string, string> = {
    source: first?.source ?? "unknown",
    landing: first?.landing ?? "unknown",
    // The new account's first page load is where its sign-in sent it back
    // to: the authorize page when an AI started the sign-in.
    via: location.pathname.startsWith("/oauth/") ? "ai_oauth" : "web",
  };
  if (first?.campaign) data.campaign = first.campaign;
  try {
    const ai = localStorage.getItem(AI_KEY);
    if (ai) data.ai_client = ai;
  } catch {}
  return data;
}

// Rendered by the authorize page: remembers which AI app asked to connect.
export function RememberAiClient({ host }: { host: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(AI_KEY, host.slice(0, 100));
    } catch {}
  }, [host]);
  return null;
}

export function SignupBeacon({ report }: { report: boolean }) {
  useEffect(() => {
    rememberFirstTouch();
    if (!report) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The Umami script is deferred, so wait for it (up to ~10 seconds).
    const send = async () => {
      const umami = (window as unknown as { umami?: Umami }).umami;
      if (!umami) {
        if (++tries < 40) timer = setTimeout(send, 250);
        return;
      }
      try {
        await umami.track("signup", signupData());
        await markSignupReported();
      } catch {}
    };
    void send();
    return () => clearTimeout(timer);
  }, [report]);
  return null;
}

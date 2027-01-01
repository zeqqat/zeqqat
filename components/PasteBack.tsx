"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { authorizeByHandAction, checkHandedAction } from "../lib/actions/authorize";
import type { SignIn } from "../lib/oauth";
import { ConsentButtons, Spinner } from "./ConsentControls";
import { CopyButton } from "./CopyButton";

// The app never calls this page, but it does come to Zeqqat with the address,
// so while the page is open it asks Zeqqat whether that happened.
const WATCH_EVERY_MS = 2000;
// A little longer than an address lasts (AUTH_CODE_TTL_MS in lib/oauth.ts).
const WATCH_FOR_MS = 11 * 60 * 1000;

// The app uses the address a moment after it is pasted, so Done asks a few
// times before it says no.
const TRIES = 5;
const BETWEEN_MS = 1000;

type Answer = "checking" | "waiting" | "refused" | "failed";

// Also what the page itself shows when it is opened again after the app got in.
export function PasteConnected({ agent, home }: { agent: string; home: string }) {
  return (
    <div role="status">
      <p className="zq-consent-warn">{agent} is connected. You can close this page.</p>
      <div className="zq-row-btns">
        <a href={home} className="zq-action zq-action-primary zq-consent-copy">
          Open your dashboard
        </a>
      </div>
    </div>
  );
}

// The app is in already, from a sign-in before this one. That is most often
// what the person came to check, so it comes first; this sign-in, which has
// not happened, is one press away.
export function PasteConnectedBefore({ agent, mcpUrl, home, children }: { agent: string; mcpUrl: string; home: string; children: React.ReactNode }) {
  const [again, setAgain] = useState(false);
  if (again) return <>{children}</>;
  return (
    <div>
      <p className="zq-consent-warn">
        {agent} is already connected to <b>{mcpUrl}</b>.
      </p>
      <div className="zq-row-btns">
        <a href={home} className="zq-action zq-action-primary zq-consent-copy">
          Open your dashboard
        </a>
      </div>
      <div className="zq-row-btns zq-consent-done">
        <button type="button" className="zq-action" onClick={() => setAgain(true)}>
          Sign in again
        </button>
      </div>
      <p className="zq-consent-who">Only needed if {agent} is asking you to sign in.</p>
    </div>
  );
}

// The consent form for an AI app that listens on nothing (lib/paste-back.ts):
// after Allow, the address to paste back shows here. It is never put in this
// page's own address, so it stays out of history and logs.
export function PasteBackConsent({ agent, signIn, before = false, children, after }: { agent: string; signIn: SignIn; before?: boolean; children: React.ReactNode; after?: React.ReactNode }) {
  const [address, allow] = useActionState(authorizeByHandAction, null);
  const [cancelled, setCancelled] = useState(false);
  const [home, setHome] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [copied, setCopied] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  // Done was pressed: go to the dashboard as soon as the app is in.
  const asked = useRef(false);
  const code = address ? new URL(address).searchParams.get("code") : null;
  const { oauthClientId, codeChallenge } = signIn;
  const over = cancelled || expired || home !== null;

  useEffect(() => {
    if (over) return;
    const until = Date.now() + WATCH_FOR_MS;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function look() {
      if (document.visibilityState === "visible") {
        try {
          const now = await checkHandedAction({ oauthClientId, codeChallenge }, code);
          if (stopped || now.state === "signed_out") return;
          if (now.state === "connected") {
            setHome(now.home);
            if (asked.current) window.location.assign(now.home);
            return;
          }
          if (now.state === "expired") return setExpired(true);
        } catch {
          // Offline, or Zeqqat is restarting: look again.
        }
      }
      if (!stopped && Date.now() < until) timer = setTimeout(look, WATCH_EVERY_MS);
    }
    timer = setTimeout(look, WATCH_EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [over, oauthClientId, codeChallenge, code]);

  async function done() {
    asked.current = true;
    setAnswer("checking");
    try {
      for (let left = TRIES; ; ) {
        const now = await checkHandedAction(signIn, code);
        if (now.state === "connected" || now.state === "signed_out") {
          if (now.state === "connected") setHome(now.home);
          window.location.assign(now.home);
          return;
        }
        if (now.state === "expired") return setExpired(true);
        if (--left === 0) {
          setAnswer(now.state);
          break;
        }
        await new Promise((r) => setTimeout(r, BETWEEN_MS));
      }
    } catch {
      setAnswer("failed");
    }
    asked.current = false;
  }

  if (home) return <PasteConnected agent={agent} home={home} />;
  if (cancelled) return <p className="zq-consent-sub">Cancelled. {agent} wasn&apos;t connected. You can close this page.</p>;

  if (expired) {
    return (
      <div role="status">
        <p className="zq-consent-warn">This address has expired. They last 10 minutes.</p>
        <div className="zq-row-btns">
          <button type="button" className="zq-action zq-action-primary zq-consent-copy" onClick={() => window.location.reload()}>
            Get a new address
          </button>
        </div>
        <p className="zq-consent-who">If {agent} has closed its Sign in window, press Sign in there instead.</p>
      </div>
    );
  }

  if (!address) {
    return (
      <>
        <form action={allow}>
          {children}
          <ConsentButtons denyAction={() => setCancelled(true)} />
        </form>
        {after}
      </>
    );
  }

  const busy = answer === "checking";
  // Copying is the first thing to do here and Done the next, so the filled
  // button moves from one to the other.
  const main = (on: boolean) => `zq-action${on ? " zq-action-primary" : ""}`;
  return (
    <div>
      <p className="zq-consent-warn">One step left: copy this address and paste it into {agent}.</p>
      <div className="zq-cbox zq-consent-say" onCopy={() => setCopied(true)}>
        <div className="zq-cbox-row">
          <code>{address}</code>
        </div>
      </div>
      <div className="zq-row-btns">
        <CopyButton text={address} label="Copy address" className={`${main(!copied)} zq-consent-copy`} onCopied={() => setCopied(true)} />
      </div>
      <p className="zq-consent-who">
        It goes in the Sign in window {agent} has open, and nowhere else. It works once, for 10 minutes.
      </p>
      <div className="zq-row-btns zq-consent-done">
        <button type="button" className={main(copied)} disabled={busy} aria-busy={busy} onClick={done}>
          Done
        </button>
        {busy && <Spinner />}
      </div>
      <p className="zq-consent-warn" role="status">
        {answer === null && copied && `Pasted it into ${agent}? Press Done.`}
        {answer === "checking" && `Checking if ${agent} is connected...`}
        {answer === "waiting" &&
          (before
            ? `This new sign-in isn't finished. Paste the address into ${agent}, then press Done again. Your earlier connection still works.`
            : `${agent} isn't connected yet. Paste the address there, then press Done again.`)}
        {answer === "refused" && `${agent} tried this address but didn't get in. Press Sign in there to start again.`}
        {answer === "failed" && "Zeqqat couldn't check just now. Press Done again."}
      </p>
    </div>
  );
}

"use client";

import { useActionState, useState } from "react";
import { authorizeByHandAction, checkHandedAction, type Handed } from "../lib/actions/authorize";
import { ConsentButtons, Spinner } from "./ConsentControls";
import { CopyButton } from "./CopyButton";

// The consent form for an AI app that listens on nothing (lib/paste-back.ts):
// after Allow, the address to paste back shows here. It is never put in this
// page's own address, so it stays out of history and logs.
export function PasteBackConsent({ agent, children, after }: { agent: string; children: React.ReactNode; after?: React.ReactNode }) {
  const [handed, allow] = useActionState(authorizeByHandAction, null);
  const [cancelled, setCancelled] = useState(false);

  if (cancelled) return <p className="zq-consent-sub">Cancelled. {agent} wasn&apos;t connected. You can close this page.</p>;

  if (handed) return <PasteAddress agent={agent} handed={handed} />;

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

// The app uses the address a moment after it is pasted, so Done asks a few
// times before it says no.
const TRIES = 5;
const BETWEEN_MS = 1000;

type Answer = "checking" | "connected" | "waiting" | "expired" | "refused" | "failed";

function PasteAddress({ agent, handed }: { agent: string; handed: Handed }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const busy = answer === "checking" || answer === "connected";

  async function done() {
    setAnswer("checking");
    try {
      for (let left = TRIES; ; ) {
        const { state, home } = await checkHandedAction(handed.check);
        if (state === "connected" || state === "signed_out") {
          if (state === "connected") setAnswer("connected");
          window.location.assign(home);
          return;
        }
        if (state === "expired" || --left === 0) return setAnswer(state);
        await new Promise((r) => setTimeout(r, BETWEEN_MS));
      }
    } catch {
      setAnswer("failed");
    }
  }

  if (answer === "expired") {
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

  return (
    <div>
      <p className="zq-consent-warn">One step left: copy this address and paste it into {agent}.</p>
      <div className="zq-cbox zq-consent-say">
        <div className="zq-cbox-row">
          <code>{handed.address}</code>
        </div>
      </div>
      <div className="zq-row-btns">
        <CopyButton text={handed.address} label="Copy address" className="zq-action zq-action-primary zq-consent-copy" />
      </div>
      <p className="zq-consent-who">
        It goes in the Sign in window {agent} has open, and nowhere else. It works once, for 10 minutes.
      </p>
      <div className="zq-row-btns zq-consent-done">
        <button type="button" className="zq-action" disabled={busy} aria-busy={busy} onClick={done}>
          Done
        </button>
        {busy && <Spinner />}
      </div>
      <p className="zq-consent-warn" role="status">
        {answer === "checking" && `Checking if ${agent} is connected...`}
        {answer === "connected" && `${agent} is connected. Opening your dashboard...`}
        {answer === "waiting" && `${agent} isn't connected yet. Paste the address there, then press Done again.`}
        {answer === "refused" && `${agent} tried this address but didn't get in. Press Sign in there to start again.`}
        {answer === "failed" && "Zeqqat couldn't check just now. Press Done again."}
      </p>
    </div>
  );
}

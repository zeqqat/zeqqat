"use client";

import { useActionState, useState } from "react";
import { authorizeByHandAction } from "../lib/actions/authorize";
import { ConsentButtons } from "./ConsentControls";
import { CopyButton } from "./CopyButton";

// The consent form for an AI app that listens on nothing (lib/paste-back.ts):
// after Allow, the address to paste back shows here. It is never put in this
// page's own address, so it stays out of history and logs.
export function PasteBackConsent({ agent, children, after }: { agent: string; children: React.ReactNode; after?: React.ReactNode }) {
  const [address, allow] = useActionState(authorizeByHandAction, null);
  const [cancelled, setCancelled] = useState(false);

  if (cancelled) return <p className="zq-consent-sub">Cancelled. {agent} wasn&apos;t connected. You can close this page.</p>;

  if (address) {
    return (
      <div role="status">
        <p className="zq-consent-warn">One step left: copy this address and paste it into {agent}.</p>
        <div className="zq-cbox zq-consent-say">
          <div className="zq-cbox-row">
            <code>{address}</code>
          </div>
        </div>
        <div className="zq-row-btns">
          <CopyButton text={address} label="Copy address" className="zq-action zq-action-primary zq-consent-copy" />
        </div>
        <p className="zq-consent-who">
          It goes in the Sign in window {agent} has open, and nowhere else. It works once, for 10 minutes.
        </p>
      </div>
    );
  }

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

"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton } from "../CopyButton";
import { track } from "../../lib/track";

// "Give this to your AI": the one way in. Anyone who isn't using an AI isn't
// who Zeqqat is for, so every start on the site is this prompt, and the AI
// does the onboarding.

export type GiveAi = { name: string; logo: string; href: string };

// `place` names where on the site the box sits, so Umami can say which copy
// of the prompt people actually take (hero, bottom, get_started...).
export function GiveBox({ prompt, ais, place, onPick }: { prompt: string; ais: GiveAi[]; place: string; onPick?: () => void }) {
  return (
    <div className="gv">
      <div className="gv-top">
        <span>Give this to your AI</span>
        <span className="gv-ais" aria-label="Works with">
          {ais.map((a) => (
            <a key={a.name} href={a.href} title={a.name} className="gv-ai" onClick={onPick}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.logo} alt={a.name} />
            </a>
          ))}
        </span>
      </div>
      <div className="gv-line">
        <span className="gv-sign" aria-hidden="true">
          &gt;
        </span>
        <p>{prompt}</p>
        <CopyButton text={prompt} className="gv-copy" track={{ event: "prompt_copied", data: { place } }} />
      </div>
    </div>
  );
}

// The header's "Get started": the same box, in a modal.
export function GetStarted({ prompt, ais, mcpUrl }: { prompt: string; ais: GiveAi[]; mcpUrl: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" className="ip-btn bl-top-btn" onClick={() => {
          setOpen(true);
          track("get_started_opened");
        }}
      >
        Get started
      </button>
      <dialog
        ref={ref}
        className="ip-modal gv-modal"
        aria-label="Give this to your AI"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
      >
        <div className="ip-modal-in">
          <div className="ip-modal-head">
            <h2>Get started</h2>
            <button type="button" className="ip-x" aria-label="Close" onClick={() => setOpen(false)}>
              ×
            </button>
          </div>
          <p className="ip-small gv-modal-sub">Paste this into your AI. It signs you in and sets everything up with you.</p>
          {/* The steps can be on this same page, so picking an AI closes the modal. */}
          <GiveBox prompt={prompt} ais={ais} place="get_started" onPick={() => setOpen(false)} />
          <p className="ip-small">
            Or add <code>{mcpUrl}</code> as a remote MCP server.
          </p>
          <p className="ip-small">
            Already have an account? <a href="/signin">Sign in</a>
          </p>
        </div>
      </dialog>
    </>
  );
}

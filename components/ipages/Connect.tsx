"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton } from "../CopyButton";

// How to connect an AI to Zeqqat, Monid and treg style: one prompt to paste
// (the agent sets itself up), or the bare MCP URL.
export function ConnectTabs({ mcpUrl, prompt }: { mcpUrl: string; prompt: string }) {
  const [tab, setTab] = useState<"prompt" | "url">("prompt");
  return (
    <div className="ip-connect">
      <div role="tablist" className="ip-pills">
        <button type="button" role="tab" aria-selected={tab === "prompt"} className="ip-pill" onClick={() => setTab("prompt")}>
          Prompt
        </button>
        <button type="button" role="tab" aria-selected={tab === "url"} className="ip-pill" onClick={() => setTab("url")}>
          MCP URL
        </button>
      </div>
      {tab === "prompt" ? (
        <div className="ip-codebox">
          <div className="ip-codebox-top">
            <span>Paste into any AI</span>
            <CopyButton text={prompt} className="ip-copy" track={{ event: "prompt_copied", data: { place: "connect_tabs" } }} />
          </div>
          <p className="ip-codebox-text">{prompt}</p>
        </div>
      ) : (
        <div className="ip-codebox">
          <div className="ip-codebox-top">
            <span>MCP server URL</span>
            <CopyButton text={mcpUrl} className="ip-copy" track={{ event: "mcp_url_copied", data: { place: "connect_tabs" } }} />
          </div>
          <p className="ip-codebox-text">{mcpUrl}</p>
        </div>
      )}
    </div>
  );
}

// The URL with Copy, and "Connect your AI", which opens the same choice in
// a modal.
export function ConnectBar({ mcpUrl, prompt, more }: { mcpUrl: string; prompt: string; more?: { href: string; label: string } }) {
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
      <div className="ip-bar">
        <span className="ip-bar-url">{mcpUrl}</span>
        <CopyButton text={mcpUrl} className="ip-copy" track={{ event: "mcp_url_copied", data: { place: "connect_bar" } }} />
        <button type="button" className="ip-btn" onClick={() => setOpen(true)}>
          Connect your AI
        </button>
      </div>
      <dialog
        ref={ref}
        className="ip-modal"
        aria-label="Connect your AI"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
      >
        <div className="ip-modal-in">
          <div className="ip-modal-head">
            <h2>Connect your AI</h2>
            <button type="button" className="ip-x" aria-label="Close" onClick={() => setOpen(false)}>
              ×
            </button>
          </div>
          <ConnectTabs mcpUrl={mcpUrl} prompt={prompt} />
          <p className="ip-small">Sign in when your AI asks. Add your apps after you&apos;re in.</p>
          <div className="ip-row">
            {more && (
              <a href={more.href} className="ip-link" onClick={() => setOpen(false)}>
                {more.label} →
              </a>
            )}
            <a href="/i/docs/self-host" className="ip-link">
              Self-host Zeqqat →
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}

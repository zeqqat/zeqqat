"use client";

import { useState } from "react";
import type { StaleEntry } from "../lib/tools-changed";

const v = (x: string | null) => (x ? `v${x}` : null);

// Shown on every page to someone whose agent is working from an old Zeqqat
// tool list (lib/tools-changed.ts): only they can fix it, by reconnecting
// Zeqqat in that agent. Reconnecting is per MCP URL, so a click lists which
// agent on which MCP URL. "the new tools" opens that agent's Tools tab,
// which shows what changed. It goes away once the agent fetches the new
// list, or once it's disconnected. Changes to wording only (descriptions)
// don't show here: everything the agent has still works.
export function StaleToolsBanner({ entries }: { entries: StaleEntry[] }) {
  const [open, setOpen] = useState(false);
  if (entries.length === 0) return null;
  const many = entries.length > 1;
  const one = entries[0];
  // A policy change alters the list without a new version: then the old
  // version would read the same as the new one, so it's left out.
  const from = !many && one.from && one.from !== one.to ? ` (${v(one.from)})` : "";
  const to = !many && one.to ? ` (${v(one.to)})` : "";
  return (
    <div className="zq-https zq-stale-tools" role="status">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
        <path d="M4 4v4h4" />
        <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
        <path d="M20 20v-4h-4" />
      </svg>
      <div className="zq-stale-body">
        <p>
          Your {many ? "agents have" : "agent has"} an old Zeqqat tool list{from}. Reconnect Zeqqat to get{" "}
          {many ? (
            "the new tools"
          ) : (
            <a className="zq-stale-link" href={one.changes}>
              the new tools
            </a>
          )}
          {to}.{" "}
          <button type="button" className="zq-stale-which" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Hide" : many ? "Which ones" : "Which one"}
          </button>
        </p>
        {open && (
          <ul className="zq-stale-list">
            {entries.map((e) => (
              <li key={`${e.agent}:${e.account}:${e.mcpUrl}`}>
                <b>{e.agent}</b> on{" "}
                <a className="zq-textlink" href={`/${e.account}/${e.workspace}/mcp-urls`}>
                  {e.mcpUrl}
                </a>
                {many && (
                  <>
                    {e.from && e.from !== e.to && <> ({v(e.from)})</>}
                    {", "}
                    <a className="zq-stale-link" href={e.changes}>
                      the new tools
                    </a>
                    {e.to && <> ({v(e.to)})</>}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

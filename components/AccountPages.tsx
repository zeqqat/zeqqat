"use client";

import { useEffect, useState } from "react";
import type { WorkspaceCard } from "../lib/accounts";
import { switchWorkspaceAction } from "../lib/actions/workspace";
import { WorkspaceForm, type InstanceChoice } from "./WorkspaceForm";
import { useBase } from "./DashboardBase";
import { InviteForm } from "./InviteForm";
import { LapIcon } from "./loops/LapCard";
import { IntegrationMark } from "./Marks";
import { Icon, Spark } from "./McpUrls";
import { WorkspaceAvatar } from "./PathSwitch";

// The account level (/<username>): Workspaces, and the count head and invite
// button the Members page shares (components/Members.tsx has the rest). Each list page has
// a big count on the left and its add button on the right, their bottoms
// on one line (Gaita, 2026-11-19).

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="zq-modal-back" onClick={onClose}>
      <div className="zq-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="zq-modal-head">
          <h2>{title}</h2>
          <button type="button" className="zq-modal-x" aria-label="Close" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="zq-new-body">{children}</div>
      </div>
    </div>
  );
}

export function CountHead({ n, one, many, info, children }: { n: number; one: string; many: string; info?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="zq-acc-head">
      <div className="zq-acc-count">
        <span className="zq-acc-count-n">{n}</span>
        <span className="zq-acc-count-l">{n === 1 ? one : many}</span>
        {info}
      </div>
      {children}
    </div>
  );
}

export function NewWorkspaceButton({ account, instances, existing }: { account: string; instances: InstanceChoice[]; existing: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="zq-action" onClick={() => setOpen(true)}>
        + New workspace
      </button>
      {open && (
        <Modal title={`New workspace in @${account}`} onClose={() => setOpen(false)}>
          <WorkspaceForm account={account} instances={instances} existing={existing} checked={instances.length === 1 ? [instances[0].id] : []} />
        </Modal>
      )}
    </>
  );
}

export function InviteButton({ workspaces }: { workspaces: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="zq-action" onClick={() => setOpen(true)}>
        + Invite
      </button>
      {open && (
        <Modal title="Invite someone" onClose={() => setOpen(false)}>
          <InviteForm workspace="" workspaces={workspaces} />
        </Modal>
      )}
    </>
  );
}

// One mark per app, however many of its instances the workspace uses.
function apps(c: WorkspaceCard) {
  return c.apps.filter((a, i) => c.apps.findIndex((b) => b.slug === a.slug) === i);
}

// Steps round a ring: a loop, beside the arrow that means one lap of it.
function LoopIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="4" r="2" fill="currentColor" />
      <circle cx="5" cy="16" r="2" fill="currentColor" />
      <circle cx="19" cy="16" r="2" fill="currentColor" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

// The card opens the workspace; the gear in its corner opens its settings.
export function WorkspaceGrid({ cards }: { cards: WorkspaceCard[] }) {
  const { account } = useBase();
  return (
    <div className="zq-acc-grid">
      {cards.map((c) => {
        const calls = c.week.reduce((a, b) => a + b, 0);
        return (
          <form action={switchWorkspaceAction} key={c.id}>
            <input type="hidden" name="workspace_id" value={c.id} />
            <button type="submit" className="zq-acc-card">
              <span className="r1">
                <WorkspaceAvatar name={c.name} />
                <span className="t">{c.name}</span>
              </span>
              <span className="r2">
                <span className="l">
                  <span className="zq-acc-num" title="People">
                    <Icon name="person" />
                    {c.people}
                  </span>
                  <span className="zq-acc-num" title="MCP URLs">
                    <Icon name="link" />
                    {c.urls}
                  </span>
                </span>
                <span className="zq-acc-num">
                  <Spark values={c.week} label={`${calls} calls this week`} w={56} h={16} />
                  {calls} this week
                </span>
              </span>
              {apps(c).length > 0 && (
                <span className="zq-acc-num zq-acc-apps" title={apps(c).map((a) => a.name).join(", ")}>
                  {apps(c).map((a) => (
                    <IntegrationMark key={a.slug} slug={a.slug} name={a.name} logo={a.logo} size={13} />
                  ))}
                </span>
              )}
              <span className="r3">
                <span className="zq-acc-num">
                  <LoopIcon />
                  <b>{c.loops}</b> {c.loops === 1 ? "loop" : "loops"}
                </span>
                <span className="zq-acc-num">
                  <LapIcon size={13} />
                  <b>{c.laps}</b> {c.laps === 1 ? "lap" : "laps"}
                </span>
              </span>
            </button>
            <a className="zq-acc-gear" href={`${account}/${c.slug}/settings`} aria-label={`Settings of ${c.name}`} title="Workspace settings">
              <GearIcon />
            </a>
          </form>
        );
      })}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { PolicyTools, type Tool } from "./PolicyClient";
import { Shield } from "./PolicyShield";
import { savePolicyFormAction } from "../lib/actions/policies";

// The client side of /policies/new: the form for one app, kept as a draft in
// this browser so going back to the apps (or reloading) loses nothing, the
// "Draft" mark on the app list, and dropping the draft once it's created.

type Draft = { name: string; description: string; allow: string[]; preset: number };
const EMPTY: Draft = { name: "", description: "", allow: [], preset: 0 };
const key = (organizationId: string, integrationId: string) => `zq_policy_draft:${organizationId}:${integrationId}`;

function readDraft(k: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(k) ?? "null") as Partial<Draft> | null;
    return d ? { ...EMPTY, ...d } : null;
  } catch {
    return null;
  }
}

function writeDraft(k: string, d: Draft) {
  try {
    if (!d.name && !d.description && !d.allow.length) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(d));
  } catch {
    // Storage off or full: the form still works, it just isn't kept.
  }
}

export function NewPolicyForm({
  organizationId,
  integrationId,
  appRef,
  prefix,
  workspaceIds,
  tools,
  presets,
  error,
}: {
  organizationId: string;
  integrationId: string;
  appRef: string;
  prefix: string;
  workspaceIds: string[];
  tools: Tool[];
  presets: { label: string; allow: string[] }[];
  error?: string;
}) {
  const k = key(organizationId, integrationId);
  // null until the saved draft has been read (the server can't see it).
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => setDraft(readDraft(k) ?? EMPTY), [k]);
  useEffect(() => {
    if (draft) writeDraft(k, draft);
  }, [k, draft]);

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  return (
    <form action={savePolicyFormAction} className="zq-in-card zq-pl-page zq-pl-form">
      <input type="hidden" name="integration_id" value={integrationId} />
      <input type="hidden" name="app" value={appRef} />
      <input type="hidden" name="visibility" value="private" />
      {workspaceIds.map((w) => (
        <input key={w} type="hidden" name="workspace" value={w} />
      ))}
      <div className="zq-pl-row is-head">
        <span className="zq-pl-ic">
          <Shield />
        </span>
        <span className="zq-pl-x">
          <span className="zq-pl-l1 zq-pl-namein">
            <span className="zq-pl-pre">{prefix}</span>
            <input
              className="zq-input"
              name="name"
              required
              maxLength={64}
              placeholder="read_only"
              aria-label="Policy name"
              value={draft?.name ?? ""}
              onChange={(e) => set({ name: e.target.value })}
              disabled={!draft}
            />
          </span>
          <input
            className="zq-input zq-pl-descin"
            name="description"
            maxLength={280}
            placeholder="What agents read, e.g. Read only, nothing changes."
            aria-label="What agents read"
            value={draft?.description ?? ""}
            onChange={(e) => set({ description: e.target.value })}
            disabled={!draft}
          />
        </span>
      </div>
      {error && <p className="zq-form-err zq-pl-err">{error}</p>}
      <nav className="zq-mu-tabs zq-in-tabs" aria-label="New policy">
        <span className="zq-mu-tab is-on">MCP tools</span>
      </nav>
      {draft && (
        <PolicyTools
          key={k}
          tools={tools}
          allow={[]}
          editable
          start="all"
          version={null}
          urls={0}
          presets={presets}
          draft={{ allow: draft.allow, preset: draft.preset }}
          onDraft={(allow, preset) => set({ allow, preset })}
        />
      )}
    </form>
  );
}

// Beside an app on the list, when a policy for it is half written.
export function DraftMark({ organizationId, integrationId }: { organizationId: string; integrationId: string }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    const read = () => setDraft(readDraft(key(organizationId, integrationId)));
    read();
    // Coming back with the browser's Back button can restore the page as it was.
    window.addEventListener("pageshow", read);
    return () => window.removeEventListener("pageshow", read);
  }, [organizationId, integrationId]);
  return draft ? <span className="zq-vp zq-pl-draft">Draft</span> : null;
}

export function ClearDraft({ organizationId, integrationId }: { organizationId: string; integrationId: string }) {
  useEffect(() => {
    try {
      localStorage.removeItem(key(organizationId, integrationId));
    } catch {
      // Nothing to clear.
    }
  }, [organizationId, integrationId]);
  return null;
}

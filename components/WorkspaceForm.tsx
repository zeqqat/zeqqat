"use client";

import { useActionState, useState } from "react";
import { createWorkspaceAction, type FormState } from "../lib/actions/workspace";
import { isReservedWorkspaceSlug } from "../lib/paths";
import { IntegrationMark } from "./Marks";

export type InstanceChoice = { id: string; alias: string; host: string; appSlug: string; appName: string; appLogo: string | null };

function slugOf(raw: string) {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

// "New workspace": the name, then the account's instances it can use. A name
// the account already uses is fine: an info box says it makes a second one,
// and at which address.
export function WorkspaceForm({
  account,
  instances,
  existing,
  checked,
}: {
  account: string;
  instances: InstanceChoice[];
  existing: string[]; // the account's workspace slugs
  checked: string[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createWorkspaceAction, {});
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>(checked);
  const base = slugOf(name);
  let next: string | null = null;
  if (base && !isReservedWorkspaceSlug(base) && existing.includes(base)) {
    let k = 2;
    while (existing.includes(`${base}-${k}`)) k++;
    next = `${base}-${k}`;
  }
  return (
    <form action={action}>
      <div className="zq-field">
        <div className="zq-label-row">
          <label className="zq-label" htmlFor="ws_name">
            Workspace name
          </label>
        </div>
        <input
          className="zq-input"
          id="ws_name"
          name="name"
          required
          placeholder="production"
          maxLength={60}
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      {instances.length > 0 && (
        <div className="zq-field">
          <span className="zq-label">Apps it can use</span>
          <div className="zq-ipick-list">
            {instances.map((i) => (
              <label key={i.id} className="zq-ipick">
                <input
                  type="checkbox"
                  name="instance_id"
                  value={i.id}
                  checked={picked.includes(i.id)}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, i.id] : p.filter((x) => x !== i.id)))}
                />
                <IntegrationMark slug={i.appSlug} name={i.appName} logo={i.appLogo} size={16} />
                <span className="t">
                  <b>{i.alias}</b>
                  <small>{i.host}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
      {next && (
        <div className="zq-info-box" role="status" style={{ marginBottom: 14 }}>
          <span className="ic" aria-hidden="true">
            i
          </span>
          <span>
            You already have a workspace called {base}. Creating this one makes a second workspace with the same name, at @{account}/{next}.
          </span>
        </div>
      )}
      {state.error && (
        <div className="zq-warn-box" role="alert">
          <span className="ic" aria-hidden="true">
            !
          </span>
          <span>{state.error}</span>
        </div>
      )}
      <div className="zq-row-actions" style={{ marginTop: 4 }}>
        <button type="submit" className="zq-action zq-action-primary" disabled={pending} style={{ width: "100%" }}>
          {pending ? "Creating..." : "Create workspace"}
        </button>
      </div>
    </form>
  );
}

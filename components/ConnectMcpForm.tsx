"use client";

import { useActionState } from "react";
import { connectMcpAppAction, type McpConnectState } from "../lib/actions/mcp-apps";
import type { ConnectHints } from "../lib/app-presets";
import { KeyInput, noAutofill } from "./KeyInput";

// An app reached through its MCP server: its MCP link and a key. Saving
// lists the server's tools into the account's catalog (lib/mcp-proxy.ts).
export function ConnectMcpForm({
  next,
  appName,
  integrationId,
  preset,
  defaultMcpUrl,
  hints,
}: {
  next: "apps" | "account";
  // Null for a new app from any MCP link.
  appName: string | null;
  integrationId?: string;
  preset?: string;
  defaultMcpUrl?: string | null;
  hints: ConnectHints;
}) {
  const [state, action, pending] = useActionState<McpConnectState, FormData>(connectMcpAppAction, {});
  return (
    <form className="zq-panel-box" action={action} style={{ maxWidth: 640 }}>
      <input type="hidden" name="next" value={next} />
      {integrationId && <input type="hidden" name="integration_id" value={integrationId} />}
      {preset && <input type="hidden" name="preset" value={preset} />}
      {!appName && (
        <div className="zq-field">
          <label className="zq-label" htmlFor="name">
            App name
          </label>
          <input className="zq-input" id="name" name="name" maxLength={80} placeholder="Taken from the server when empty" defaultValue={state.values?.name ?? ""} {...noAutofill} />
          <p className="zq-help">Its tools are listed as @your-account/its-name.</p>
        </div>
      )}
      <div className="zq-field">
        <label className="zq-label" htmlFor="alias">
          Name
        </label>
        <input
          className="zq-input"
          id="alias"
          name="alias"
          required
          maxLength={40}
          defaultValue={state.values?.alias ?? "production"}
          {...noAutofill}
        />
        <p className="zq-help">How agents and your activity log refer to this {appName ?? "app"}, for example production.</p>
      </div>
      <div className="zq-field">
        <label className="zq-label" htmlFor="mcp_url">
          {hints.urlLabel}
        </label>
        <input
          className="zq-input"
          id="mcp_url"
          name="mcp_url"
          type="url"
          required
          placeholder={hints.urlPlaceholder}
          defaultValue={state.values?.mcpUrl ?? defaultMcpUrl ?? ""}
          {...noAutofill}
        />
        <p className="zq-help">{hints.urlHelp}</p>
      </div>
      <div className="zq-field">
        <label className="zq-label" htmlFor="api_key">
          {hints.keyLabel}
        </label>
        <KeyInput id="api_key" name="api_key" placeholder={hints.keyPlaceholder} />
        <p className="zq-help">{hints.keyHelp}</p>
      </div>
      {state.error && (
        <div className="zq-warn-box" role="alert">
          <span className="ic" aria-hidden="true">
            !
          </span>
          <span>{state.error}</span>
        </div>
      )}
      <div className="zq-row-actions" style={{ marginTop: 4 }}>
        <button type="submit" className="zq-action zq-action-primary" disabled={pending}>
          {pending ? "Listing its tools..." : "Save"}
        </button>
      </div>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { connectMcpAppAction, type McpConnectState, startMcpSignInAction } from "../lib/actions/mcp-apps";
import type { Next } from "../lib/connect-place";
import type { ConnectHints } from "../lib/app-presets";
import { CatalogChoice } from "./CatalogChoice";
import { signedInToTaken } from "../lib/same-account";
import { KeyInput, noAutofill } from "./KeyInput";

// An app reached through its MCP server: its MCP link and a key, or a
// sign-in with the app when it offers one (lib/mcp-oauth.ts). Saving lists
// the server's tools into the account's catalog (lib/mcp-proxy.ts).

// Why a sign-in sent the person back here (app/api/mcp-oauth/callback).
const SIGN_IN_ERRORS: Record<string, string> = {
  denied: "The sign-in was cancelled, so nothing was saved.",
  expired: "That sign-in took too long or was started elsewhere. Start it again.",
  taken: "This app already has an instance with that name. Pick another name and sign in again.",
  failed: "Signing in didn't finish, so nothing was saved. Try again, or use an API key.",
};
export function ConnectMcpForm({
  next,
  appName,
  integrationId,
  preset,
  defaultMcpUrl,
  hints,
  signInError,
  signInHas,
  catalogChoice,
}: {
  next: Next;
  // Null for a new app from any MCP link.
  appName: string | null;
  integrationId?: string;
  preset?: string;
  defaultMcpUrl?: string | null;
  hints: ConnectHints;
  // From ?signin= after a sign-in that didn't finish.
  signInError?: string;
  // The connection that already has the account signed in to.
  signInHas?: string;
  // For the operator adding a new app: @zeqqat or their own account.
  catalogChoice?: { zeqqat: string; account: string } | null;
}) {
  const [saved, action, saving] = useActionState<McpConnectState, FormData>(connectMcpAppAction, {});
  const [started, signIn, starting] = useActionState<McpConnectState, FormData>(startMcpSignInAction, {});
  // Whichever was tried last carries the message and what was typed.
  const [tried, setTried] = useState<"key" | "signin">("key");
  const state = tried === "signin" ? started : saved;
  const pending = saving || starting;
  const error = state.error ?? (signInError === "same_account" ? signedInToTaken(signInHas, appName ?? "the app", "saved") : signInError ? SIGN_IN_ERRORS[signInError] : undefined);
  const app = appName ?? "the app";
  return (
    <form className="zq-panel-box" action={action} style={{ maxWidth: 640 }}>
      <input type="hidden" name="next" value={next} />
      {integrationId && <input type="hidden" name="integration_id" value={integrationId} />}
      {preset && <input type="hidden" name="preset" value={preset} />}
      {catalogChoice && !integrationId && <CatalogChoice {...catalogChoice} />}
      {!appName && (
        <div className="zq-field">
          <label className="zq-label" htmlFor="name">
            App name
          </label>
          <input className="zq-input" id="name" name="name" maxLength={80} placeholder="Taken from the server when empty" defaultValue={state.values?.name ?? ""} {...noAutofill} />
          <p className="zq-help">Its tools are listed as @{catalogChoice ? "zeqqat" : "your-account"}/its-name.</p>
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
          defaultValue={state.values?.mcpUrl ?? hints.fixedUrl ?? defaultMcpUrl ?? ""}
          {...noAutofill}
        />
        <p className="zq-help">{hints.urlHelp}</p>
      </div>
      {hints.signIn && (
        <div className="zq-field">
          <button type="submit" formAction={signIn} onClick={() => setTried("signin")} className="zq-action zq-action-primary" disabled={pending}>
            {starting ? "Opening the sign-in..." : `Sign in with ${app}`}
          </button>
          <p className="zq-help">
            {hints.fixedUrl
              ? `You approve Zeqqat on ${app}, on your own account. No key to copy.`
              : `Works with ${app}'s cloud and with your own install: Zeqqat signs in at the MCP link above. No key to copy.`}
          </p>
          <p className="zq-label" style={{ marginTop: 18 }}>
            Or use an API key
          </p>
        </div>
      )}
      <div className="zq-field">
        <label className="zq-label" htmlFor="api_key">
          {hints.keyLabel}
        </label>
        <KeyInput id="api_key" name="api_key" placeholder={hints.keyPlaceholder} />
        <p className="zq-help">{hints.keyHelp}</p>
      </div>
      {error && (
        <div className="zq-warn-box" role="alert">
          <span className="ic" aria-hidden="true">
            !
          </span>
          <span>{error}</span>
        </div>
      )}
      <div className="zq-row-actions" style={{ marginTop: 4 }}>
        <button type="submit" onClick={() => setTried("key")} className={hints.signIn ? "zq-action" : "zq-action zq-action-primary"} disabled={pending}>
          {saving ? "Listing its tools..." : hints.signIn ? "Save with key" : "Save"}
        </button>
      </div>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { connectAppAction, type ConnectState } from "../lib/actions/instances";
import type { ConnectHints } from "../lib/app-presets";
import { KeyInput, noAutofill } from "./KeyInput";

// An instance of an imported app: where it lives and the key Zeqqat sends.
export function ConnectAppForm({
  next,
  integrationId,
  appName,
  defaultBaseUrl,
  hints,
}: {
  next: "apps" | "account";
  integrationId: string;
  appName: string;
  defaultBaseUrl: string | null;
  // What to call the fields for an app Zeqqat knows (lib/app-presets.ts).
  hints?: ConnectHints;
}) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(connectAppAction, {});
  return (
    <form className="zq-panel-box" action={action} style={{ maxWidth: 640 }}>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="integration_id" value={integrationId} />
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
        <p className="zq-help">How agents and your activity log refer to this {appName}, for example production.</p>
      </div>
      <div className="zq-field">
        <label className="zq-label" htmlFor="base_url">
          {hints?.urlLabel ?? "API URL"}
        </label>
        <input
          className="zq-input"
          id="base_url"
          name="base_url"
          type="url"
          required
          placeholder={hints?.urlPlaceholder ?? "https://api.example.com"}
          defaultValue={state.values?.baseUrl ?? (hints ? "" : (defaultBaseUrl ?? ""))}
          {...noAutofill}
        />
        <p className="zq-help">{hints?.urlHelp ?? "Where the API answers. Filled in from the spec when it says."}</p>
      </div>
      <div className="zq-field">
        <label className="zq-label" htmlFor="api_key">
          {hints?.keyLabel ?? "API key or token"}
        </label>
        <KeyInput id="api_key" name="api_key" placeholder={hints?.keyPlaceholder ?? "Paste an API key or token"} />
        <p className="zq-help">
          {hints?.keyHelp ??
            "Sent the way the spec says (a header, a Bearer token or Basic auth). Encrypted, never shown again. Leave it empty for an API that needs no key."}
        </p>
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
          {pending ? "Checking..." : "Save"}
        </button>
      </div>
    </form>
  );
}

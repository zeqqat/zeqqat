"use client";

import { useActionState, useState } from "react";
import { startAppSignInAction } from "../lib/actions/app-oauth";
import { connectAppAction, type ConnectState } from "../lib/actions/instances";
import type { Next } from "../lib/connect-place";
import type { ConnectHints } from "../lib/app-presets";
import { signedInToTaken } from "../lib/same-account";
import { KeyInput, noAutofill } from "./KeyInput";

const SIGN_IN_ERRORS: Record<string, string> = {
  denied: "The sign-in was cancelled, so nothing was saved.",
  expired: "That sign-in took too long or was started elsewhere. Start it again.",
  taken: "This app already has an instance with that name. Pick another name and sign in again.",
  failed: "Signing in didn't finish, so nothing was saved. Try again.",
  no_channel: "That Google account has no YouTube channel, so nothing was saved. Sign in with the account that has one.",
};

// An instance of an imported app: where it lives and the key Zeqqat sends.
// Apps that GitHub or Google run are connected by signing in instead
// (lib/oauth-apps.ts); GitHub still takes a token, and OpenRouter a key, for
// those who prefer one.
export function ConnectAppForm({
  next,
  integrationId,
  appName,
  defaultBaseUrl,
  hints,
  signIn,
  signInError,
  signInHas,
}: {
  next: Next;
  integrationId: string;
  appName: string;
  defaultBaseUrl: string | null;
  // What to call the fields for an app Zeqqat knows (lib/app-presets.ts).
  hints?: ConnectHints;
  // Set for an app connected by signing in: the platform's name, whether
  // this Zeqqat has its client set up, and where repositories are picked.
  signIn?: { label: string; ready: boolean; installUrl?: string | null; access: string; youtube?: { terms: string; guidelines: string; privacy: string } | null };
  signInError?: string;
  // The connection that already has the account signed in to.
  signInHas?: string;
}) {
  const [saved, action, saving] = useActionState<ConnectState, FormData>(connectAppAction, {});
  const [started, startSignIn, starting] = useActionState<ConnectState, FormData>(startAppSignInAction, {});
  const [tried, setTried] = useState<"key" | "signin">(signIn ? "signin" : "key");
  const state = tried === "signin" ? started : saved;
  const pending = saving || starting;
  const error = state.error ?? (signInError === "same_account" ? signedInToTaken(signInHas, signIn?.label ?? appName, "saved", !!signIn?.youtube) : signInError ? SIGN_IN_ERRORS[signInError] : undefined);
  // Google's apps take no key at all; GitHub's takes one as a fallback.
  const nothing = hints?.nothingToPaste;
  const keyless = Boolean(signIn) && !hints?.keyLabel;
  const byToken = /token/i.test(hints?.keyLabel ?? "");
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
      {signIn && (
        <div className="zq-field">
          <button
            type="submit"
            formAction={startSignIn}
            onClick={() => setTried("signin")}
            className="zq-action zq-action-primary"
            disabled={pending || !signIn.ready}
          >
            {starting ? "Opening the sign-in..." : `Sign in with ${signIn.label}`}
          </button>
          <p className="zq-help">
            {signIn.ready ? signIn.access : `Signing in with ${signIn.label} isn't set up on this Zeqqat yet. Its operator adds it in the settings.`}
            {signIn.installUrl && (
              <>
                {" "}
                Already signed in? Change which repositories Zeqqat reaches{" "}
                <a href={signIn.installUrl} target="_blank" rel="noreferrer">
                  on GitHub
                </a>
                .
              </>
            )}
          </p>
          {signIn.youtube && (
            <p className="zq-help">
              By connecting, you agree to <a href={signIn.youtube.terms} target="_blank" rel="noreferrer">YouTube&rsquo;s Terms of Service</a>, and that
              the videos you upload follow its <a href={signIn.youtube.guidelines} target="_blank" rel="noreferrer">Community Guidelines</a>. See
              Zeqqat&rsquo;s <a href="/privacy">privacy notice</a> and the{" "}
              <a href={signIn.youtube.privacy} target="_blank" rel="noreferrer">Google Privacy Policy</a>.
            </p>
          )}
          {!keyless && (
            <p className="zq-label" style={{ marginTop: 18 }}>
              Or use {byToken ? "a token" : "an API key"}
            </p>
          )}
        </div>
      )}
      {nothing && <p className="zq-help">{nothing}</p>}
      {!keyless && !nothing && !hints?.fixedUrl && (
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
      )}
      {!keyless && !nothing && (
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
      )}
      {error && (
        <div className="zq-warn-box" role="alert">
          <span className="ic" aria-hidden="true">
            !
          </span>
          <span>{error}</span>
        </div>
      )}
      {!keyless && (
        <div className="zq-row-actions" style={{ marginTop: 4 }}>
          <button type="submit" onClick={() => setTried("key")} className={signIn ? "zq-action" : "zq-action zq-action-primary"} disabled={pending}>
            {saving ? "Checking..." : signIn ? `Save with ${byToken ? "token" : "key"}` : "Save"}
          </button>
        </div>
      )}
    </form>
  );
}

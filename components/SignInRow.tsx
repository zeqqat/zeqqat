"use client";

import { useActionState } from "react";
import { signInAgainAction, type SignInAgainState } from "../lib/actions/sign-in-again";

// The sign-in row on an instance's Manage tab, for an app connected by
// signing in instead of pasting a key. Signing in again keeps the instance
// as it is and only swaps what Zeqqat signs in with (lib/sign-in-again.ts).

// ?signin= when the person comes back from the app.
const CAME_BACK: Record<string, string> = {
  denied: "The sign-in was cancelled, so nothing changed.",
  expired: "That sign-in took too long or was started elsewhere. Start it again.",
  failed: "Signing in didn't finish, so nothing changed. Try again.",
  same_channel:
    "Google signed in to a channel another connection already has, so nothing changed. Pick the other channel on Google's page. It can be listed under an older name.",
};

export function SignInRow({
  instanceId,
  base,
  label,
  as,
  ended,
  canEdit,
  result,
}: {
  instanceId: string;
  base?: "account";
  label: string;
  // Who that is, when the sign-in is for one account (a YouTube channel).
  as?: string;
  // The app no longer accepts the sign-in Zeqqat has.
  ended: boolean;
  canEdit: boolean;
  result?: string;
}) {
  const [state, action, pending] = useActionState<SignInAgainState, FormData>(signInAgainAction, {});
  // Coming back with a channel that is taken: the next try is still for another.
  const other = result === "other" || result === "same_channel";
  const error = state.error ?? (result ? CAME_BACK[result] : undefined);
  return (
    <form action={action} className="zq-mu-mrow">
      <input type="hidden" name="instance_id" value={instanceId} />
      {base && <input type="hidden" name="base" value={base} />}
      <div className="zq-mu-mrow-h">
        <span className="zq-mu-mrow-t">
          <b>Sign-in</b>
          <small>
            {ended ? (
              <>
                <span className="zq-ip-amber">{label} stopped accepting this sign-in.</span> Use the same account as before
              </>
            ) : (
              `Signed in with ${label}${as ? ` as ${as}` : ""}`
            )}
          </small>
        </span>
        {canEdit && (
          <button type="submit" className={`zq-action zq-action-sm zq-mu-mbtn${ended ? " zq-action-primary" : ""}`} disabled={pending}>
            {pending ? "Opening..." : "Sign in again"}
          </button>
        )}
      </div>
      {error && (
        <div className="zq-mu-mform" role="alert">
          <p className="zq-form-err">{error}</p>
        </div>
      )}
      {other && canEdit && (
        <div className="zq-mu-mform" role="alert">
          {result === "other" && <p className="zq-ip-note">That&rsquo;s a different {label} account than before, so nothing changed.</p>}
          <div className="zq-mu-mform-b">
            <button type="submit" name="any_account" value="1" className="zq-action zq-action-sm" disabled={pending}>
              Use the other account
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

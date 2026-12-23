"use client";

import { useActionState, useState } from "react";
import { replaceKeyAction, type ConnectState } from "../lib/actions/instances";
import { KeyInput } from "./KeyInput";

// The API key row on an instance's Manage tab. Replacing a key runs the same
// connection test as connecting: the new key is only stored if Dokploy
// accepts it. An instance that was signed in to holds no key (`signedIn`),
// and pasting one takes the place of the sign-in.
export function KeyRow({ instanceId, appName, canEdit, signedIn = false }: { instanceId: string; appName: string; canEdit: boolean; signedIn?: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ConnectState, FormData>(replaceKeyAction, {});
  return (
    <div className="zq-mu-mrow">
      <div className="zq-mu-mrow-h">
        <span className="zq-mu-mrow-t">
          <b>API key</b>
          <small>{signedIn ? "None. It uses the sign-in" : <>Saved and encrypted. It can&rsquo;t be shown again</>}</small>
        </span>
        {canEdit && (
          <button type="button" className="zq-action zq-action-sm zq-mu-mbtn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {signedIn ? "Use a key" : "Replace"}
          </button>
        )}
      </div>
      {open && (
        <form action={action} className="zq-mu-mform">
          <input type="hidden" name="instance_id" value={instanceId} />
          <KeyInput name="api_key" required aria-label="New API key" placeholder={`New ${appName} API key`} />
          {state.error && <p className="zq-form-err">{state.error}</p>}
          <div className="zq-mu-mform-b">
            <button type="submit" className="zq-action zq-action-sm zq-action-primary" disabled={pending}>
              {pending ? "Testing..." : "Test and save"}
            </button>
            <button type="button" className="zq-action zq-action-sm" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

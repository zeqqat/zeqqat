"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { enterSetupToken } from "../lib/actions/setup-token";

export const SETUP_TOKEN_HINT = {
  settings: "It's ZEQQAT_SETUP_TOKEN, in the settings of the server or platform that runs this Zeqqat.",
  log: "It's in this Zeqqat's logs, on the line that says Setup token. Open them on the server or platform that runs it.",
} as const;

// Before Google, GitHub or email sign-in on an install nobody owns yet.
export function SetupTokenForm({ place }: { place: keyof typeof SETUP_TOKEN_HINT }) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <form
      className="zq-email-form"
      onSubmit={(e) => {
        e.preventDefault();
        setError(undefined);
        start(async () => {
          const r = await enterSetupToken(token).catch(() => ({ ok: false, error: "Something went wrong. Try again." }));
          if (r.ok) router.refresh();
          else setError(r.error);
        });
      }}
    >
      <label className="zq-visually-hidden" htmlFor="zq-setup-token">
        Setup token
      </label>
      <input
        id="zq-setup-token"
        className="zq-input zq-tok"
        required
        autoComplete="off"
        spellCheck={false}
        placeholder="Setup token"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        disabled={pending}
      />
      <span className="zq-field-h">{SETUP_TOKEN_HINT[place]}</span>
      {error && (
        <p className="zq-consent-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="zq-google" disabled={pending || !token.trim()}>
        Continue
      </button>
    </form>
  );
}

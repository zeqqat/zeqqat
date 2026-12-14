"use client";

import { useState, type InputHTMLAttributes } from "react";

// An API key field. Not type="password" on purpose: a password field makes
// the browser treat the form as a sign-in, fill the field above it (the URL)
// with a saved email and offer to save the key as a password afterwards.
// The key is masked with CSS instead (.zq-key-input), and password managers
// are told to leave the field alone. The eye button shows the key, so the
// person can check what they pasted.
export function KeyInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const { className, style, ...rest } = props;
  const [shown, setShown] = useState(false);
  return (
    <span className="zq-key-wrap" style={style}>
      <input
        {...rest}
        type="text"
        className={`zq-input zq-key-input${shown ? " zq-key-shown" : ""} ${className ?? ""}`.trim()}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-1p-ignore=""
        data-lpignore="true"
        data-bwignore="true"
        data-form-type="other"
      />
      <button
        type="button"
        className="zq-key-eye"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide key" : "Show key"}
        aria-pressed={shown}
        title={shown ? "Hide key" : "Show key"}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </span>
  );
}

// Same opt-outs for the plain fields that sit next to a key (name, URL).
export const noAutofill = {
  autoComplete: "off",
  "data-1p-ignore": "",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;

"use client";

import { useState } from "react";
import { track as send } from "../lib/track";

export function CopyButton({
  text,
  label = "Copy",
  className = "zq-copy",
  track,
  onCopied,
}: {
  text: string;
  label?: string;
  className?: string;
  /** An Umami event to send after a successful copy. */
  track?: { event: string; data?: Record<string, string> };
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          onCopied?.();
          if (track) send(track.event, track.data);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard access denied — nothing useful to do but leave the
          // button unchanged so the user can select the text manually.
        }
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

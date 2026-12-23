"use client";

import { useState } from "react";

// A lesson: its title, the AI that wrote it, and the start of its note. A
// tap anywhere on it opens the whole note; no button is repeated on each.
export function LessonCard({ title, note, by }: { title: string; note: string; by: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <button type="button" className={`zq-lp-lesson${open ? " is-open" : ""}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <b>{title}</b>
      <span className="zq-lp-who">{by}</span>
      <span className="zq-lp-note">{note}</span>
    </button>
  );
}

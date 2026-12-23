import type { RequestCard as Card } from "../../lib/activity";
import type { LapCard as Lap } from "../../lib/loops/pages";
import { LapCard } from "../loops/LapCard";
import { RequestCard } from "./RequestCard";

// Requests and laps in one list, newest first. `loopsBase` is where the
// loops' pages are when that isn't `base` (the account's Overview).
export function ActivityFeed({ requests, laps, limit, base, loopsBase = base }: { requests: Card[]; laps: Lap[]; limit: number; base: string; loopsBase?: string }) {
  const items = [
    ...requests.map((c) => ({ at: c.lastAt, el: <RequestCard key={c.id} card={c} linked base={base} /> })),
    ...laps.map((l) => ({ at: l.at, el: <LapCard key={l.id} lap={l} base={loopsBase} /> })),
  ];
  items.sort((a, b) => b.at.localeCompare(a.at));
  return <div className="zq-act-list">{items.slice(0, limit).map((i) => i.el)}</div>;
}

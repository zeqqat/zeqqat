import type { RequestCard as Card } from "../../lib/activity";
import type { LapCard as Lap } from "../../lib/loops/pages";
import type { AppEvent } from "../../lib/app-events";
import { LapCard } from "../loops/LapCard";
import { AppEventCard } from "./AppEventCard";
import { RequestCard } from "./RequestCard";

// Requests, laps and apps connected or disconnected in one list, newest first. `loopsBase` is where the
// loops' pages are when that isn't `base` (the account's Overview).
export function ActivityFeed({ requests, laps, apps = [], limit, base, loopsBase = base }: { requests: Card[]; laps: Lap[]; apps?: AppEvent[]; limit: number; base: string; loopsBase?: string }) {
  const items = [
    ...requests.map((c) => ({ at: c.lastAt, el: <RequestCard key={c.id} card={c} linked base={base} /> })),
    ...laps.map((l) => ({ at: l.at, el: <LapCard key={l.id} lap={l} base={loopsBase} /> })),
    ...apps.map((e) => ({ at: e.at, el: <AppEventCard key={e.id} event={e} base={base} /> })),
  ];
  items.sort((a, b) => b.at.localeCompare(a.at));
  return <div className="zq-act-list">{items.slice(0, limit).map((i) => i.el)}</div>;
}

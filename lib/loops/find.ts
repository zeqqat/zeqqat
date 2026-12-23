import { KIND_TEXT, LOOP_KINDS } from "./definition";
import type { LoopCardData } from "./pages";

// Search and filters on the loop lists. Picks in one group add up ("any of
// these"); groups narrow each other, the same as Activity's filters.

export type LoopPicks = { needs: string[]; ws: string[]; kind: string[]; seen: string[] };
export type LoopGroup = keyof LoopPicks;
export const NO_PICKS: LoopPicks = { needs: [], ws: [], kind: [], seen: [] };
export const LOOP_GROUPS: [LoopGroup, string][] = [
  ["needs", "Status"],
  ["ws", "Workspace"],
  ["kind", "Type"],
  ["seen", "Private or public"],
];

// What each group can pick from. A group with nothing to pick isn't shown.
export function loopChoices(cards: LoopCardData[]): Record<LoopGroup, [value: string, label: string][]> {
  const ws = new Map<string, string>();
  for (const c of cards) if (c.workspace) ws.set(c.workspace.id, c.workspace.name);
  const waiting = cards.filter((c) => c.needsYou).length;
  return {
    needs: waiting ? [["you", `Needs you (${waiting})`]] : [],
    ws: [...ws].sort((a, b) => a[1].localeCompare(b[1])),
    kind: LOOP_KINDS.map((k) => [k, KIND_TEXT[k].label]),
    seen: [["private", "Private"], ["public", "Public"]],
  };
}

// Every word has to be in the loop's name, the text under it, its apps or
// who made it.
export function findLoops(cards: LoopCardData[], q: string, picks: LoopPicks = NO_PICKS): LoopCardData[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const any = (g: LoopGroup, v: string) => picks[g].length === 0 || picks[g].includes(v);
  return cards.filter((c) => {
    if (!any("needs", c.needsYou ? "you" : "") || !any("ws", c.workspace?.id ?? "") || !any("kind", c.kind) || !any("seen", c.isPublic ? "public" : "private")) return false;
    const text = [c.name, c.description, c.owner.name, `@${c.owner.slug}`, ...c.apps.map((a) => a.name)].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

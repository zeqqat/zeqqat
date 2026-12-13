// How the Apps page groups instance cards: one group per app, in the order
// the apps first appear.

export const APPS_ALL_COOKIE = "zq_apps_all";

export function groupByApp<T extends { appSlug: string }>(cards: T[]): T[][] {
  const by = new Map<string, T[]>();
  for (const c of cards) by.set(c.appSlug, [...(by.get(c.appSlug) ?? []), c]);
  return [...by.values()];
}

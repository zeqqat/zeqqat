import { accountHref, hrefIn } from "./guard";

// Where a "connect an app" form sits, which decides whether the app also
// joins a workspace and which page comes next:
//   overview  the overview of a workspace that has no app yet
//   apps      a workspace's Add page
//   account   the account's Add page (the app joins no workspace)
export const NEXTS = ["overview", "apps", "account"] as const;
export type Next = (typeof NEXTS)[number];

export function nextOf(formData: FormData): Next {
  const n = formData.get("next")?.toString();
  return NEXTS.find((x) => x === n) ?? "apps";
}

export type PlaceWorkspace = { organizationId: string; organizationSlug: string; workspaceId: string; workspaceSlug: string };
type Account = { organizationId: string; organizationSlug: string };

// The workspace the new app joins.
export function workspaceFor(next: Next, ws: PlaceWorkspace | null): PlaceWorkspace | null {
  return next === "account" ? null : ws;
}

// The page that lists the apps to pick from; ?app= on it opens one's form.
export function pickPage(next: Next, acct: Account, ws: PlaceWorkspace | null): string {
  if (next === "overview" && ws) return hrefIn(ws);
  return `${next === "account" || !ws ? accountHref(acct) : hrefIn(ws)}/apps/add`;
}

// Where the person goes once the app is saved.
export function savedPage(next: Next, acct: Account, ws: PlaceWorkspace | null, alias: string): string {
  if (next === "overview" && ws) return hrefIn(ws);
  return `${next === "account" || !ws ? accountHref(acct) : hrefIn(ws)}/apps?connected=${encodeURIComponent(alias)}`;
}

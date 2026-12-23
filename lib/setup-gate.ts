// Until a workspace has its first Dokploy, its admin can open only the
// overview (which is the connect screen then), Loops, Agents, the page that
// adds an app, and Releases. Their own
// profile (/account) and the account level (/<username>/...) aren't about
// one workspace's Dokploy, so they stay open too (components/AppShell.tsx
// only gates workspace pages). Everything else in a workspace is about a
// Dokploy that isn't there yet, so the side menu asks them to connect first
// instead of opening an empty page.
// components/AppFrame.tsx decides who is gated.
//
// `rel` is the path inside the workspace: "" for /<username>/<workspace>,
// "/releases" for its Releases page (lib/paths.ts).
// Loops stay open as well: a loop can use any app, and each one says itself
// which apps are still missing. A lap links to its calls in Activity, so one
// call's page opens too.
// Someone who came in through their AI (/auth.md) has an agent connected and
// no app: adding any app is the way on, and that agent can be disconnected.
const OPEN_WITHOUT_DOKPLOY = ["/releases", "/loops", "/activity/call", "/apps/add", "/agents"];

export function openWithoutDokploy(rel: string): boolean {
  const path = rel.replace(/\/+$/, "");
  if (path === "") return true;
  return OPEN_WITHOUT_DOKPLOY.some((p) => path === p || path.startsWith(`${p}/`));
}

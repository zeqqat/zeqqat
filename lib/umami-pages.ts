// Which pages Umami's heatmaps and session replays record (recorder.js).
//
// Pure, shared by the tag (components/analytics.tsx) and the CSP (proxy.ts),
// so the two agree. Only pages anyone can read without an account: the
// landing page, the /i guide pages, docs and the like. Never the signed-in
// dashboard, whose pages show account names, and never sign-in or sign-up,
// which have forms. Umami shows a heatmap by loading the page in a frame on
// its own origin, so these pages, and only these, may be framed by it.
const RECORDED_ROOTS = new Set(["", "i", "about", "blog", "docs", "releases", "privacy", "terms"]);

export function isRecordedPage(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const path = pathname.split(/[?#]/)[0];
  const first = path.split("/").filter(Boolean)[0] ?? "";
  return RECORDED_ROOTS.has(first);
}

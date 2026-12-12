// Google Analytics 4 on zeqqat.com's public pages.
//
// Pure helpers, shared by the tag (components/analytics.tsx), the page-change
// guard (components/GoogleAnalyticsGuard.tsx) and the CSP (proxy.ts), so the
// three agree on what is public and which origins the tag talks to.
//
// GA sets cookies and sends visits to Google, unlike the self-hosted Umami.
// So it only measures the pages anyone can read without an account (the
// landing page, blog, docs and the like), never the signed-in dashboard,
// whose URLs carry account and workspace names.

// A GA4 measurement ID, e.g. G-ABC123XYZ. Checked before it goes into the
// inline config script, so a bad env value can't become script text.
const MEASUREMENT_ID = /^G-[A-Z0-9]{4,20}$/;

export function gaMeasurementId(raw = process.env.GA_MEASUREMENT_ID): string | null {
  const id = raw?.trim().toUpperCase();
  return id && MEASUREMENT_ID.test(id) ? id : null;
}

// Where gtag.js loads from and sends hits to (Google's own CSP guidance).
export const GA_CONNECT_ORIGINS = [
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://*.googletagmanager.com",
];

// Public pages: the first path segment of every page a visitor can read
// without signing in. "i" holds the guide pages and the blog (/i/...), the
// pages the SEO work is about. Anything else (an account, a workspace, OAuth,
// invites, password resets) gets no Google tag.
const PUBLIC_ROOTS = new Set(["", "i", "about", "blog", "docs", "releases", "privacy", "terms", "demo", "signin", "signup"]);

export function isPublicPage(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const path = pathname.split(/[?#]/)[0];
  const first = path.split("/").filter(Boolean)[0] ?? "";
  return PUBLIC_ROOTS.has(first);
}

// gtag's own install snippet, with the ID already checked above.
export function gaConfigScript(id: string): string {
  return `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${id}');`;
}

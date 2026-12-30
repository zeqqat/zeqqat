// The apps in the picture on the landing page and /i/mcp-gateway, in the
// order they show. A new app goes in here when it can be connected
// (tests/unit/app-grid.test.ts fails until it is). `full` logos bring their
// own background, so they fill the tile.
export type GridApp = { slug: string; name: string; logo: string; full?: boolean };

export const GRID_APPS: GridApp[] = [
  { slug: "github", name: "GitHub", logo: "/logos/github-app.svg", full: true },
  { slug: "google_analytics", name: "Google Analytics", logo: "/logos/google-analytics.svg" },
  { slug: "search_console", name: "Search Console", logo: "/logos/search-console.svg" },
  { slug: "coolify", name: "Coolify", logo: "/logos/coolify-app.svg", full: true },
  { slug: "openrouter", name: "OpenRouter", logo: "/logos/openrouter.svg", full: true },
  { slug: "posthog", name: "PostHog", logo: "/logos/posthog.svg", full: true },
  { slug: "dokploy", name: "Dokploy", logo: "/logos/dokploy-dark.svg" },
  { slug: "vercel_ai_gateway", name: "Vercel AI Gateway", logo: "/logos/vercel.svg" },
  { slug: "openship", name: "Openship", logo: "/logos/openship.png", full: true },
  { slug: "umami", name: "Umami", logo: "/logos/umami.png", full: true },
  { slug: "openseo", name: "OpenSEO", logo: "/logos/openseo.png", full: true },
  { slug: "monid", name: "Monid", logo: "/logos/monid.svg", full: true },
  { slug: "treg", name: "Treg", logo: "/logos/treg.svg", full: true },
];

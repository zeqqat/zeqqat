import type { Example } from "./ipages";

// What the Umami and OpenSEO MCP server pages (app/i/(site)/mcp-servers/)
// offer to ask. Each is something Zeqqat really does today; the tools
// named are real: Umami's from the bundled catalog (catalog/umami), and
// OpenSEO's from the tools its MCP server lists.

export const UMAMI_EXAMPLES: Example[] = [
  { ask: "How many visitors did my site get last week, compared with the week before?", does: "Calls getWebsiteStats: pageviews, visitors, visits, bounces and time on site, with the earlier period beside it." },
  { ask: "What are my top pages and where did the visitors come from this month?", does: "Ranks pages, referrers and countries with getWebsiteMetrics." },
  { ask: "Who's on my site right now?", does: "Reads the last few minutes with getRealtime and getWebsiteActive." },
  { ask: "Which campaigns brought visitors, by UTM source?", does: "Reads your UTM tags with getWebsiteUtmMetrics." },
  { ask: "How did my signup funnel do this week, and where do people drop off?", does: "Runs a saved funnel with getWebsiteFunnel, or follows paths with getWebsiteJourneys." },
  { ask: "Add a note on today's date: launched the new pricing page.", does: "Creates an annotation with createWebsiteAnnotation, so the next spike has an explanation." },
];

export const OPENSEO_EXAMPLES: Example[] = [
  { ask: "Which of my pages get Search Console impressions but few clicks?", does: "Reads clicks, impressions and position per page with get_search_console_performance." },
  { ask: "Find keywords people search for my niche, with volume and difficulty.", does: "Uses research_keywords and get_keyword_metrics. These spend DataForSEO credits." },
  { ask: "Who ranks for 'self-hosted analytics' and what do they rank for that I don't?", does: "Reads the results page with get_serp_results and a domain's keywords with get_ranked_keywords." },
  { ask: "Audit my site and tell me the three fixes that matter most.", does: "Starts run_site_audit, then reads the findings with get_audit_issues." },
  { ask: "Is my new page indexed by Google? If not, why?", does: "Checks it with inspect_urls, from your Search Console." },
  { ask: "Which landing pages bring organic visitors, from Google Analytics?", does: "Reads GA4 with get_google_analytics_organic_landing_pages." },
];

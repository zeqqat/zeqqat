import type { Example } from "./ipages";

// What the Umami, OpenSEO, Coolify and PostHog MCP server pages (app/i/(site)/mcp-servers/)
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

// Coolify's names are operationIds from catalog/coolify.
export const COOLIFY_EXAMPLES: Example[] = [
  { ask: "What's running on my Coolify, and is anything stopped?", does: "Lists applications, databases and services with list-applications and the matching list tools, with their status." },
  { ask: "My app's last deploy failed. Read the logs and tell me why.", does: "Finds the deployment with list-deployments-by-app-uuid, then reads it with get-deployment-by-uuid and get-application-logs-by-uuid." },
  { ask: "Redeploy My App and watch until it's up.", does: "Starts it with deploy-by-tag-or-uuid, then checks the deployment until it finishes." },
  { ask: "Add DATABASE_URL to My App's environment and restart it.", does: "Creates the variable with create-env-by-application-uuid and restarts with restart-application-by-uuid." },
  { ask: "Are my database backups running? When was the last one?", does: "Reads the backup settings with get-database-backups-by-uuid and the runs with list-backup-executions." },
  { ask: "Which apps run on my second server?", does: "Reads the server with get-server-by-uuid and what it hosts with get-resources-by-server-uuid." },
];

// PostHog's tools come from its own MCP server (posthog.com/docs/model-context-protocol/tools).
export const POSTHOG_EXAMPLES: Example[] = [
  { ask: "How many people signed up this week, and from which pages did they come?", does: "Runs a trends or funnel query on your PostHog events and breaks it down by page." },
  { ask: "Where do people drop off between landing on pricing and paying?", does: "Builds a funnel from your events and reads the step where most people leave." },
  { ask: "What are the top new errors since yesterday's deploy?", does: "Reads PostHog error tracking and lists the new issues with how many people they hit." },
  { ask: "Roll the new-checkout flag out to 20% of users.", does: "Edits the feature flag's rollout. A change like this is an edit tool, and you choose whether your AI may use it." },
  { ask: "Which of my experiments has a winner?", does: "Reads each running experiment and its results." },
  { ask: "Make a dashboard with signups, activation and weekly active users.", does: "Creates the insights and a dashboard that holds them." },
];

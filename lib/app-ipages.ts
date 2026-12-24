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

// Openship's names are its own MCP tools, from catalog/openship.
export const OPENSHIP_EXAMPLES: Example[] = [
  { ask: "What is broken on my Openship right now?", does: "Reads the open problems across every project and server with get_issues." },
  { ask: "My app's last deploy failed. Read the logs and tell me why.", does: "Finds the deployment with get_deployments, then reads it with get_deployments_by_id and get_deployments_by_id_logs." },
  { ask: "Roll My App back to the deploy before this one.", does: "Lists its deployments and calls post_deployments_by_id_rollback on the earlier one." },
  { ask: "Install Redis from the app catalog and tell me when it's up.", does: "Finds it with get_apps_catalog, installs it with post_apps, deploys it and follows the deployment until it finishes." },
  { ask: "Add DATABASE_URL to My App and redeploy it.", does: "Saves the variable with patch_projects_by_id_env, then starts post_deployments_by_id_redeploy." },
  { ask: "Is My App backed up, and how often?", does: "Reads its schedules and how long backups are kept with get_projects_by_projectId_backup_policies." },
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

// GitHub's names are operationIds from catalog/github. The Zeqqat GitHub App
// asks for contents, issues and pull requests (read and write) and Actions
// and checks (read), so every example stays inside those.
export const GITHUB_EXAMPLES: Example[] = [
  { ask: "My last CI run on main failed. Read the logs and tell me why.", does: "Finds the run with actions/list-workflow-runs-for-repo, its jobs with actions/list-jobs-for-workflow-run, and reads actions/download-job-logs-for-workflow-run." },
  { ask: "Which pull requests are waiting on me, and which have failing checks?", does: "Searches with search/issues-and-pull-requests, then reads each head commit's checks with checks/list-for-ref." },
  { ask: "Fix the typo in README.md and open a pull request.", does: "Reads the file with repos/get-content, makes a branch with git/create-ref, commits with repos/create-or-update-file-contents and opens it with pulls/create." },
  { ask: "Open an issue for the bug we just found, with the steps to reproduce.", does: "Creates it with issues/create, in the repository you name." },
  { ask: "Review the open pull request on my API repo and leave comments.", does: "Reads the changes with pulls/list-files and posts a review with pulls/create-review." },
  { ask: "Which repositories can you reach?", does: "Lists them with apps/list-installation-repos-for-authenticated-user. Only the ones you picked when you installed the app." },
];

// Google Analytics names are operationIds from catalog/google_analytics.
// Zeqqat signs in with read-only access, so every example only reads.
export const GA_EXAMPLES: Example[] = [
  { ask: "Which pages got the most organic visitors in the last 28 days?", does: "Runs data.properties.runReport with landingPage and sessions, filtered to organic search." },
  { ask: "How many people are on my site right now, and on which pages?", does: "Reads data.properties.runRealtimeReport." },
  { ask: "Did traffic drop after last week's deploy? Compare the two weeks.", does: "Runs one report with two date ranges and reads the difference by channel." },
  { ask: "Which countries and devices convert best?", does: "Runs a report with country, deviceCategory and your key events." },
  { ask: "Which of my Google Analytics properties is this site?", does: "Lists them with admin.accountSummaries.list." },
  { ask: "Which events and custom dimensions does this property track?", does: "Reads data.properties.getMetadata." },
];

// Search Console names are operationIds from catalog/search_console.
export const GSC_EXAMPLES: Example[] = [
  { ask: "Which queries show my site on Google, and where do I rank?", does: "Runs searchanalytics.query with the query dimension: clicks, impressions, click rate and average position." },
  { ask: "Which pages get impressions but almost no clicks?", does: "Runs searchanalytics.query by page and sorts by impressions against click rate." },
  { ask: "Is my new blog post indexed? If not, why?", does: "Checks it with urlInspection.index.inspect." },
  { ask: "I just published five pages. Submit my sitemap.", does: "Sends it with sitemaps.submit, an edit tool, so it runs only if your MCP URL allows edit." },
  { ask: "Did my sitemap have errors last time Google read it?", does: "Reads sitemaps.list and sitemaps.get." },
  { ask: "Which sites can you see in my Search Console?", does: "Lists them with sites.list." },
];

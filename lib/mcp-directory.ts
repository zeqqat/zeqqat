// The MCP server directory (/i/mcp-servers and /i/mcp-servers/<slug>).
//
// BUILT_IN is what Zeqqat connects today, each with its own page. REQUESTABLE
// is other apps' MCP servers that Zeqqat doesn't have built in yet: each gets
// a page that says so plainly, cites the app's own MCP docs (or says there
// is none), and a "Request this integration" button whose clicks land in
// Umami as `integration_request` (and `integration_request_removed`).
//
// `install` is where a visitor installs the app's MCP server today: the
// app's own docs or repository, or a well-known community server where the
// app has none (marked by `official: false`). Facts were checked against the
// linked pages on DIRECTORY_CHECKED. Never present a REQUESTABLE app as
// working through Zeqqat. Search demand stays out of this file: it's public.

export const DIRECTORY_PATH = "/i/mcp-servers";
export const DIRECTORY_CHECKED = "2026-12-20";

export type BuiltInApp = { slug: string; name: string; logo: string; line: string };

export const BUILT_IN: BuiltInApp[] = [
  { slug: "github", name: "GitHub", logo: "/logos/github.svg", line: "CI logs, pull requests, issues and reviews on the repositories you pick." },
  { slug: "google-analytics", name: "Google Analytics", logo: "/logos/google-analytics.svg", line: "GA4 reports, read-only, after you sign in with Google." },
  { slug: "search-console", name: "Search Console", logo: "/logos/search-console.svg", line: "Queries, positions, URL inspection and sitemaps." },
  { slug: "coolify", name: "Coolify", logo: "/logos/coolify.svg", line: "Apps, deployments, variables and backups on your own Coolify." },
  { slug: "dokploy", name: "Dokploy", logo: "/logos/dokploy-dark.svg", line: "Deploys, logs, domains, databases and backups on your own Dokploy." },
  { slug: "openship", name: "Openship", logo: "/logos/openship.png", line: "Deploys, logs, rollbacks, domains and one-click apps on Openship, your own or its cloud." },
  { slug: "umami", name: "Umami", logo: "/logos/umami.png", line: "Visitors, pages, referrers and funnels from your own Umami." },
  { slug: "openseo", name: "OpenSEO", logo: "/logos/openseo.png", line: "Keywords, rankings, backlinks and site audits from your own OpenSEO." },
];

export type Source = { label: string; href: string };

export type RequestableApp = {
  slug: string;
  name: string;
  /** Logo in /public/logos, or none (the page shows the first letter). */
  logo?: string;
  category: string;
  /** Where to install its MCP server: official docs or repo, else a community one. */
  install: Source;
  /** What the app is, in one line. */
  what: string;
  /** Does the app's maker run an MCP server of its own? */
  official: boolean;
  /** Who runs it and what it is, or what exists instead. Plain sentences. */
  server: string;
  sources: Source[];
  /** What people use an MCP connection to this app for. */
  uses: string[];
  /** Why this one fits Zeqqat, or what's different about it. Optional. */
  note?: string;
};

export const REQUESTABLE: RequestableApp[] = [
  {
    slug: "figma",
    name: "Figma",
    category: "Design",
    install: { label: "Figma: install the Figma MCP server", href: "https://developers.figma.com/docs/figma-mcp-server/remote-server-installation" },
    what: "Figma is where many teams design their apps and websites.",
    official: true,
    server: "Yes. Figma runs its own MCP server, both as a remote server and as a local one inside the Figma desktop app.",
    sources: [{ label: "Figma: the Figma MCP server", href: "https://developers.figma.com/docs/figma-mcp-server/" }],
    uses: [
      "Read a frame's layout, spacing, colors and text styles so the code your AI writes matches the design.",
      "Turn a selected component into a React or HTML component.",
      "List the variables and styles a file uses.",
    ],
  },
  {
    slug: "aws",
    name: "AWS",
    category: "Cloud",
    install: { label: "GitHub: awslabs/mcp", href: "https://github.com/awslabs/mcp" },
    what: "Amazon Web Services runs servers, storage and databases for a large share of the internet.",
    official: true,
    server: "Yes. AWS Labs publishes a set of open source MCP servers, one per area, such as documentation, pricing, CloudWatch and infrastructure as code.",
    sources: [{ label: "GitHub: awslabs/mcp", href: "https://github.com/awslabs/mcp" }],
    uses: [
      "Ask what a service costs before you build on it.",
      "Read CloudWatch logs and alarms when something breaks.",
      "Look up current AWS documentation instead of guessing.",
    ],
  },
  {
    slug: "slack",
    name: "Slack",
    category: "Chat",
    install: { label: "Slack: Slack MCP server", href: "https://docs.slack.dev/ai/slack-mcp-server/" },
    what: "Slack is where many teams talk, share files and get alerts.",
    official: true,
    server: "Yes. Slack runs an MCP server of its own, documented on Slack's developer site.",
    sources: [{ label: "Slack: Slack MCP server overview", href: "https://docs.slack.dev/ai/slack-mcp-server/" }],
    uses: [
      "Summarize what happened in a channel while you were away.",
      "Find the thread where a decision was made.",
      "Post a short update to a channel when a task is done.",
    ],
  },
  {
    slug: "notion",
    name: "Notion",
    logo: "/logos/notion.svg",
    category: "Docs and notes",
    install: { label: "Notion: get started with Notion MCP", href: "https://developers.notion.com/docs/get-started-with-mcp" },
    what: "Notion holds many teams' docs, wikis, notes and task lists.",
    official: true,
    server: "Yes. Notion runs a hosted MCP server, and publishes an open source one you can run yourself.",
    sources: [
      { label: "Notion: get started with Notion MCP", href: "https://developers.notion.com/docs/get-started-with-mcp" },
      { label: "Notion: an inside look at the hosted MCP server", href: "https://www.notion.com/blog/notions-hosted-mcp-server-an-inside-look" },
    ],
    uses: [
      "Search your workspace and answer from your own pages.",
      "Write meeting notes or a spec into a new page.",
      "Update a task list or database row.",
    ],
  },
  {
    slug: "linear",
    name: "Linear",
    logo: "/logos/linear.svg",
    category: "Issues and projects",
    install: { label: "Linear: MCP server", href: "https://linear.app/docs/mcp" },
    what: "Linear is an issue tracker that many software teams plan their work in.",
    official: true,
    server: "Yes. Linear runs a remote MCP server of its own.",
    sources: [{ label: "Linear: MCP server", href: "https://linear.app/docs/mcp" }],
    uses: [
      "Open an issue for the bug you just found, with the steps to reproduce.",
      "List what's assigned to you this cycle.",
      "Move an issue to done when the fix ships.",
    ],
  },
  {
    slug: "jira",
    name: "Jira",
    category: "Issues and projects",
    install: { label: "GitHub: atlassian/atlassian-mcp-server", href: "https://github.com/atlassian/atlassian-mcp-server" },
    what: "Jira is Atlassian's issue tracker, and Confluence is its wiki.",
    official: true,
    server: "Yes. Atlassian runs a remote MCP server that covers Jira and Confluence.",
    sources: [
      { label: "Atlassian: the remote MCP server", href: "https://www.atlassian.com/blog/announcements/remote-mcp-server" },
      { label: "GitHub: atlassian/atlassian-mcp-server", href: "https://github.com/atlassian/atlassian-mcp-server" },
    ],
    uses: [
      "Summarize the open tickets in a sprint.",
      "Create a ticket from a bug report.",
      "Find the Confluence page that explains a system.",
    ],
  },
  {
    slug: "datadog",
    name: "Datadog",
    category: "Monitoring",
    install: { label: "Datadog: set up the MCP server", href: "https://docs.datadoghq.com/mcp_server/setup/" },
    what: "Datadog collects metrics, logs and traces from servers and apps.",
    official: true,
    server: "Yes. Datadog runs an MCP server of its own.",
    sources: [{ label: "Datadog: MCP server", href: "https://docs.datadoghq.com/mcp_server/" }],
    uses: [
      "Ask why error rates went up after a deploy.",
      "Read the logs around an alert.",
      "List the monitors that are firing right now.",
    ],
  },
  {
    slug: "supabase",
    name: "Supabase",
    logo: "/logos/supabase.svg",
    category: "Databases",
    install: { label: "Supabase: Supabase MCP server", href: "https://supabase.com/docs/guides/ai-tools/mcp" },
    what: "Supabase is a hosted Postgres database with auth, storage and functions.",
    official: true,
    server: "Yes. Supabase runs an MCP server of its own.",
    sources: [{ label: "Supabase: Supabase MCP server", href: "https://supabase.com/docs/guides/ai-tools/mcp" }],
    uses: [
      "Describe your tables and how they relate.",
      "Run a read-only query to answer a question about your data.",
      "Write and apply a migration.",
    ],
  },
  {
    slug: "obsidian",
    name: "Obsidian",
    category: "Docs and notes",
    install: { label: "GitHub: cyanheads/obsidian-mcp-server (community)", href: "https://github.com/cyanheads/obsidian-mcp-server" },
    what: "Obsidian is a notes app that keeps your notes as Markdown files on your own computer.",
    official: false,
    server:
      "No. Obsidian doesn't ship an MCP server yet. A request for one on Obsidian's forum says an MCP item is on the roadmap, with no date. Today people use community servers that read the vault on their own computer.",
    sources: [{ label: "Obsidian forum: Official MCP core plugin", href: "https://forum.obsidian.md/t/official-mcp-core-plugin/109276" }],
    uses: [
      "Answer questions from your own notes.",
      "Add a daily note or append to an existing one.",
      "Find every note that mentions a project.",
    ],
    note: "Your vault lives on your computer, so Zeqqat would reach it through the Zeqqat CLI, which runs local MCP servers and dials out without opening a port.",
  },
  {
    slug: "salesforce",
    name: "Salesforce",
    category: "CRM",
    install: { label: "Salesforce: Hosted MCP servers", href: "https://developer.salesforce.com/docs/platform/hosted-mcp-servers/guide" },
    what: "Salesforce is the CRM many sales and support teams work in.",
    official: true,
    server: "Yes. Salesforce runs hosted MCP servers of its own, generally available since April 2026.",
    sources: [{ label: "Salesforce: Hosted MCP servers", href: "https://developer.salesforce.com/docs/platform/hosted-mcp-servers/guide" }],
    uses: [
      "Look up an account and its open opportunities.",
      "Log a call or update a deal's stage.",
      "List the cases that are waiting on your team.",
    ],
  },
  {
    slug: "grafana",
    name: "Grafana",
    category: "Monitoring",
    install: { label: "GitHub: grafana/mcp-grafana", href: "https://github.com/grafana/mcp-grafana" },
    what: "Grafana shows dashboards and alerts for metrics and logs, and many people run it themselves.",
    official: true,
    server: "Yes. Grafana Labs publishes an open source MCP server for Grafana.",
    sources: [{ label: "GitHub: grafana/mcp-grafana", href: "https://github.com/grafana/mcp-grafana" }],
    uses: [
      "Find the dashboard for a service and read what it shows.",
      "Query Prometheus or Loki behind a panel.",
      "List the alerts that fired overnight.",
    ],
    note: "Grafana is often self-hosted next to apps on Dokploy or Coolify, which is the setup Zeqqat is built for.",
  },
  {
    slug: "cloudflare",
    name: "Cloudflare",
    logo: "/logos/cloudflare.svg",
    category: "Cloud",
    install: { label: "GitHub: cloudflare/mcp-server-cloudflare", href: "https://github.com/cloudflare/mcp-server-cloudflare" },
    what: "Cloudflare runs DNS, a CDN, Workers and storage for many sites.",
    official: true,
    server: "Yes. Cloudflare runs a set of remote MCP servers, one per product area.",
    sources: [{ label: "GitHub: cloudflare/mcp-server-cloudflare", href: "https://github.com/cloudflare/mcp-server-cloudflare" }],
    uses: [
      "Add or check a DNS record.",
      "Read a Worker's logs after a failed request.",
      "List what's in an R2 bucket or a D1 database.",
    ],
  },
  {
    slug: "linkedin",
    name: "LinkedIn",
    category: "Social",
    install: { label: "GitHub: stickerdaniel/linkedin-mcp-server (community)", href: "https://github.com/stickerdaniel/linkedin-mcp-server" },
    what: "LinkedIn is the social network for work.",
    official: false,
    server: "No. LinkedIn has not published an MCP server, and every LinkedIn MCP server today is a community project.",
    sources: [{ label: "MCP Playground: LinkedIn MCP server, no official one (Dec 2026)", href: "https://mcpplaygroundonline.com/blog/linkedin-mcp-server" }],
    uses: ["Draft a post from notes.", "Read how your recent posts did.", "Look up a company page."],
  },
  {
    slug: "sentry",
    name: "Sentry",
    logo: "/logos/sentry.svg",
    category: "Monitoring",
    install: { label: "Sentry: Sentry MCP server", href: "https://docs.sentry.io/ai/mcp/" },
    what: "Sentry records the errors and crashes in your apps.",
    official: true,
    server: "Yes. Sentry runs a remote MCP server of its own.",
    sources: [{ label: "Sentry: Sentry MCP server", href: "https://docs.sentry.io/ai/mcp/" }],
    uses: [
      "Read the newest errors since the last deploy.",
      "Explain an error from its stack trace.",
      "Resolve an issue once the fix ships.",
    ],
  },
  {
    slug: "n8n",
    name: "n8n",
    category: "Automation",
    install: { label: "n8n: Accessing the n8n MCP server", href: "https://docs.n8n.io/advanced-ai/accessing-n8n-mcp-server/" },
    what: "n8n is a workflow automation tool, and many people run it on their own server.",
    official: true,
    server: "Yes. An n8n instance can act as an MCP server, so an AI can find and run the workflows you allow.",
    sources: [{ label: "n8n: Accessing the n8n MCP server", href: "https://docs.n8n.io/advanced-ai/accessing-n8n-mcp-server/" }],
    uses: ["Run a workflow by asking for it.", "List the workflows your AI may run.", "Check whether last night's run failed."],
    note: "Self-hosted n8n sits on the same servers as Dokploy and Coolify apps, so it would share one connection with them.",
  },
  {
    slug: "gitlab",
    name: "GitLab",
    category: "Code",
    install: { label: "GitLab: GitLab MCP server", href: "https://docs.gitlab.com/user/gitlab_duo/model_context_protocol/mcp_server/" },
    what: "GitLab hosts code, merge requests and CI pipelines, on gitlab.com or on your own server.",
    official: true,
    server: "Yes. GitLab ships an MCP server of its own, generally available since October 2026.",
    sources: [{ label: "GitLab: GitLab MCP server", href: "https://docs.gitlab.com/user/gitlab_duo/model_context_protocol/mcp_server/" }],
    uses: [
      "Read why a pipeline failed.",
      "Open a merge request with a fix.",
      "List the merge requests waiting on your review.",
    ],
    note: "Zeqqat already connects GitHub, so GitLab would work the same way: the projects you pick, deletes off until you turn them on.",
  },
  {
    slug: "gmail",
    name: "Gmail",
    category: "Email",
    install: { label: "Google: Configure the Gmail MCP server", href: "https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server" },
    what: "Gmail is Google's email.",
    official: true,
    server: "Yes. Google runs a Gmail MCP server as part of its Google Workspace MCP servers.",
    sources: [{ label: "Google: Configure the Gmail MCP server", href: "https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server" }],
    uses: ["Summarize unread mail from today.", "Find the email with an invoice or an order.", "Draft a reply for you to send."],
    note: "Zeqqat already signs in with Google for Analytics and Search Console.",
  },
  {
    slug: "home-assistant",
    name: "Home Assistant",
    category: "Self-hosted",
    install: { label: "Home Assistant: Model Context Protocol Server", href: "https://www.home-assistant.io/integrations/mcp_server/" },
    what: "Home Assistant runs a smart home on your own hardware.",
    official: true,
    server: "Yes. Home Assistant has a built-in MCP Server integration.",
    sources: [{ label: "Home Assistant: Model Context Protocol Server", href: "https://www.home-assistant.io/integrations/mcp_server/" }],
    uses: ["Ask which lights or devices are on.", "Turn a scene on or off.", "Check a sensor's history."],
    note: "Home Assistant is self-hosted, like Dokploy and Coolify, and usually sits on a home network. Zeqqat's CLI can reach servers there without opening a port.",
  },
  {
    slug: "vercel",
    name: "Vercel",
    category: "Hosting",
    install: { label: "Vercel: Vercel MCP", href: "https://vercel.com/docs/mcp/vercel-mcp" },
    what: "Vercel hosts websites and Next.js apps.",
    official: true,
    server: "Yes. Vercel runs a remote MCP server of its own.",
    sources: [{ label: "Vercel: Vercel MCP", href: "https://vercel.com/docs/mcp/vercel-mcp" }],
    uses: ["Read why the last deployment failed.", "List your projects and their domains.", "Check a deployment's runtime logs."],
  },
  {
    slug: "stripe",
    name: "Stripe",
    logo: "/logos/stripe.svg",
    category: "Payments",
    install: { label: "Stripe: Model Context Protocol", href: "https://docs.stripe.com/mcp" },
    what: "Stripe takes payments and runs subscriptions for online businesses.",
    official: true,
    server: "Yes. Stripe runs an MCP server of its own.",
    sources: [{ label: "Stripe: Model Context Protocol", href: "https://docs.stripe.com/mcp" }],
    uses: ["Look up a customer and their last payments.", "Find failed payments this week.", "Check what a subscription costs and when it renews."],
    note: "Money tools would count as edit or delete tools, which stay off until you turn them on.",
  },
  {
    slug: "shopify",
    name: "Shopify",
    logo: "/logos/shopify.svg",
    category: "Ecommerce",
    install: { label: "Shopify: Dev MCP server", href: "https://shopify.dev/docs/apps/build/devmcp" },
    what: "Shopify runs online stores.",
    official: true,
    server: "Yes. Shopify publishes MCP servers, including one for building on Shopify and one for a store's catalog.",
    sources: [{ label: "Shopify: Dev MCP server", href: "https://shopify.dev/docs/apps/build/devmcp" }],
    uses: ["Ask which products sold best this month.", "Update a product's description.", "Find orders that haven't shipped."],
  },
  {
    slug: "discord",
    name: "Discord",
    logo: "/logos/discord.svg",
    category: "Chat",
    install: { label: "GitHub: SaseQ/discord-mcp (community)", href: "https://github.com/SaseQ/discord-mcp" },
    what: "Discord is where many communities and open source projects talk.",
    official: false,
    server:
      "No. Discord runs an MCP server for searching its developer documentation, but none for reading or posting in your servers. Those are community projects that use a bot token.",
    sources: [{ label: "Discord: documentation MCP server", href: "https://docs.discord.com/mcp" }],
    uses: [
      "Summarize what people asked in a support channel this week.",
      "Find the message where a bug was first reported.",
      "Post a release note to an announcements channel.",
    ],
  },
  {
    slug: "gemini",
    name: "Gemini",
    logo: "/logos/gemini.svg",
    category: "AI models",
    install: { label: "GitHub: jamubc/gemini-mcp-tool (community)", href: "https://github.com/jamubc/gemini-mcp-tool" },
    what: "Gemini is Google's family of AI models.",
    official: false,
    server:
      "No. Google doesn't publish an MCP server for calling Gemini. People who search for one usually want Claude or another AI to hand work to Gemini, such as a long document or an image, through a community server and their own Gemini API key.",
    sources: [{ label: "GitHub: gemini-mcp-tool, a community server", href: "https://github.com/jamubc/gemini-mcp-tool" }],
    uses: ["Ask Gemini for a second opinion on a plan.", "Send a very long file to Gemini to summarize.", "Generate an image with Gemini."],
    note: "Your Gemini key would stay with Zeqqat, encrypted, and never reach the AI that calls it.",
  },
  {
    slug: "postgres",
    name: "Postgres",
    category: "Databases",
    install: { label: "GitHub: crystaldba/postgres-mcp (community)", href: "https://github.com/crystaldba/postgres-mcp" },
    what: "Postgres is the open source database many apps run on.",
    official: false,
    server:
      "There's no single official one. The Postgres server that the MCP project published as a reference has been archived, and hosted Postgres providers such as Supabase and Neon run their own.",
    sources: [{ label: "GitHub: modelcontextprotocol/servers-archived", href: "https://github.com/modelcontextprotocol/servers-archived" }],
    uses: ["Describe your tables.", "Answer a question with a read-only query.", "Find slow queries."],
    note: "A database is where read-only access matters most. On Zeqqat every tool is labeled read, create, edit or delete, and each connection decides which kinds it gets.",
  },
  {
    slug: "proxmox",
    name: "Proxmox",
    category: "Self-hosted",
    install: { label: "Docker Hub: Proxmox MCP server (community)", href: "https://hub.docker.com/mcp/server/proxmox/overview" },
    what: "Proxmox VE runs virtual machines and containers on your own servers, and is a homelab favorite.",
    official: false,
    server: "No. Proxmox doesn't publish an MCP server. Community servers exist, including one in Docker's MCP catalog.",
    sources: [{ label: "Docker Hub: Proxmox MCP server (community)", href: "https://hub.docker.com/mcp/server/proxmox/overview" }],
    uses: ["List your VMs and containers and which are stopped.", "Start or restart a VM.", "Check a node's CPU, memory and storage."],
    note: "The people who run Proxmox are often the same people who run Dokploy and Coolify, and it usually sits on a home or office network. Zeqqat's CLI can reach servers there without opening a port.",
  },
];

export function requestable(slug: string): RequestableApp | null {
  return REQUESTABLE.find((a) => a.slug === slug) ?? null;
}

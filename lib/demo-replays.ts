// The example questions on the general page (/i/mcp-gateway), each with a
// replay: what the agent shows and what Zeqqat logs, side by side. They are
// about the apps people connect, never one app, and best when two apps answer
// one question together.
//
// Every read was first run for real through Zeqqat (2026-12-24, v0.16.1): the
// same tools, in the same order, with the same kind of answer. Names, ids and
// numbers are swapped, so no real project shows. The blocked call was not
// sent: the default rules refuse it (zeqqat_search says it is allowed on no
// instance). Keep it that way: a step goes in only if Zeqqat can really do it
// today, and "blocked" only if the default rules really block it.

export type ReplayApp = { name: string; logo: string };

const GITHUB: ReplayApp = { name: "GitHub", logo: "/logos/github.svg" };
const COOLIFY: ReplayApp = { name: "Coolify", logo: "/logos/coolify.svg" };
const SEARCH_CONSOLE: ReplayApp = { name: "Search Console", logo: "/logos/search-console.svg" };
const UMAMI: ReplayApp = { name: "Umami", logo: "/logos/umami.png" };

// One step the agent takes: a catalog lookup (zeqqat_search), or a call to an
// app through the run tools (zeqqat_read, zeqqat_create, zeqqat_edit, zeqqat_delete).
export type ReplayLookup = { search: string };

export type ReplayCall = {
  app: ReplayApp; // whose tool it is: each call shows its app
  tool: string; // operationId, as the agent passes it to zeqqat_<kind>
  action: string; // its canonical action, as Activity shows it (@zeqqat/<app>.http.<action>)
  summary: string; // the catalog's one-line summary (catalog/<app>/openapi.json)
  kind: "read" | "create" | "edit" | "delete";
  outcome: "ok" | "blocked";
  inputs: Record<string, unknown>;
  ms: number;
  hidden?: number; // secrets replaced by handles in the result
};

export type ReplayStep = ReplayLookup | ReplayCall;

export function isLookup(s: ReplayStep): s is ReplayLookup {
  return "search" in s;
}

export type ReplayTurn = {
  ask: string; // what the person types; also the request's reason in Activity
  steps: ReplayStep[];
  answer: string[]; // the agent's reply, one entry per paragraph; `code` in backticks, "> " starts a log excerpt
};

export type Replay = {
  slug: string;
  ask: string; // the tab's words and the first turn's ask
  title: string; // for the page's <title>
  turns: ReplayTurn[];
};

export const REPLAYS: Replay[] = [
  {
    slug: "live",
    ask: "Is my last push live?",
    title: "Is my last push live?",
    turns: [
      {
        ask: "Is my last push live?",
        steps: [
          { search: "workflow runs, application deployments" },
          {
            app: GITHUB,
            tool: "actions/list-workflow-runs-for-repo",
            action: "actions_list_workflow_runs_for_repo",
            summary: "List workflow runs for a repository",
            kind: "read",
            outcome: "ok",
            inputs: { owner: "my-team", repo: "my-app", branch: "main", per_page: 3 },
            ms: 412,
          },
          {
            app: COOLIFY,
            tool: "list-deployments-by-app-uuid",
            action: "list_deployments_by_app_uuid",
            summary: "List application deployments",
            kind: "read",
            outcome: "ok",
            inputs: { uuid: "kq3vt8xlm2w9", take: 2 },
            ms: 344,
          },
        ],
        answer: [
          "Yes, it's live. I checked both ends:",
          "> GitHub    3f9c1ab  Add checkout page  checks passed\nCoolify   3f9c1ab  finished, 2 min 55 s after the push",
          "It's the same commit in both places, so what you pushed is what your visitors see.",
        ],
      },
    ],
  },
  {
    slug: "search",
    ask: "Which pages show up on Google but get no clicks?",
    title: "Which pages show up on Google but get no clicks?",
    turns: [
      {
        ask: "Which pages show up on Google but get no clicks?",
        steps: [
          { search: "search queries pages clicks, website metrics" },
          {
            app: SEARCH_CONSOLE,
            tool: "searchanalytics.query",
            action: "searchanalytics_query",
            summary: "Query your data with filters and parameters that you define",
            kind: "read",
            outcome: "ok",
            inputs: { siteUrl: "sc-domain:example.com", startDate: "2026-11-26", endDate: "2026-12-23", dimensions: ["PAGE"] },
            ms: 538,
          },
          {
            app: UMAMI,
            tool: "getWebsiteMetrics",
            action: "get_website_metrics",
            summary: "Get ranked website metrics",
            kind: "read",
            outcome: "ok",
            inputs: { websiteId: "7c1e4a52", type: "path", limit: 15 },
            ms: 187,
          },
        ],
        answer: [
          "Two pages, over the last 28 days:",
          "> /guides/pricing   410 times shown  0 clicks  position 6\n/blog/changelog   95 times shown   0 clicks  position 22",
          "Start with the pricing guide. Umami has it as your third most viewed page, so people read it once they're on your site. On Google they see it and don't click.",
          "Want me to write a better title and description for it?",
        ],
      },
    ],
  },
  {
    slug: "branches",
    ask: "Which branches can I delete?",
    title: "Which branches can I delete?",
    turns: [
      {
        ask: "Which branches can I delete?",
        steps: [
          {
            app: GITHUB,
            tool: "repos/list-branches",
            action: "repos_list_branches",
            summary: "List branches",
            kind: "read",
            outcome: "ok",
            inputs: { owner: "my-team", repo: "my-app" },
            ms: 263,
          },
          {
            app: GITHUB,
            tool: "repos/compare-commits",
            action: "repos_compare_commits",
            summary: "Compare two commits",
            kind: "read",
            outcome: "ok",
            inputs: { owner: "my-team", repo: "my-app", basehead: "main...add-search" },
            ms: 301,
          },
          {
            app: GITHUB,
            tool: "repos/compare-commits",
            action: "repos_compare_commits",
            summary: "Compare two commits",
            kind: "read",
            outcome: "ok",
            inputs: { owner: "my-team", repo: "my-app", basehead: "main...new-checkout" },
            ms: 318,
          },
        ],
        answer: ["`add-search` can go: everything in it is already in main. Keep `new-checkout`, it has 1 commit that main doesn't."],
      },
      {
        ask: "Delete add-search.",
        steps: [
          {
            app: GITHUB,
            tool: "git/delete-ref",
            action: "git_delete_ref",
            summary: "Delete a reference",
            kind: "delete",
            outcome: "blocked",
            inputs: { owner: "my-team", repo: "my-app", ref: "heads/add-search" },
            ms: 3,
          },
        ],
        answer: [
          "I can't. Deletes aren't allowed on this MCP URL, so Zeqqat stopped the call before it reached GitHub. The branch is still there.",
          "If you want me to do it, allow this one tool in Zeqqat and ask again.",
        ],
      },
    ],
  },
];

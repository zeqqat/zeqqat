import { sql } from "drizzle-orm";
import { db } from "../db";
import { publicUrl } from "./env";
import { BUILT_IN } from "./mcp-directory";

// The docs zeqqat_docs searches: short sections written for agents.
// The tool descriptions carry everything a normal task needs; these are
// for the less common questions (why was a call denied, what is a
// connection, how does the user add an integration). Each section is
// ranked with Postgres full-text search, so no extension and no index
// table are needed at this size. Each section links to the heading with the same
// id on its public page (content/docs, /i/docs/<page>).

export type DocSection = { id: string; page: string; title: string; text: string };

export const AGENT_DOCS: DocSection[] = [
  {
    id: "overview",
    page: "tools",
    title: "How Zeqqat works",
    text:
      "Zeqqat is an MCP gateway. One MCP URL gives an agent access to the integrations (tool sets such as GitHub or Coolify) a person connected, on the instances (servers) they added. " +
      "The agent sees up to fifteen built-in tools: zeqqat_import adds an app from a link to its OpenAPI spec, zeqqat_search finds tools, zeqqat_describe shows one tool's inputs and outputs, zeqqat_read, zeqqat_create, zeqqat_edit and zeqqat_delete call a tool of that kind on one instance (read, create and edit only where this MCP URL allows them; zeqqat_delete always, so a delete that isn't allowed is refused and shows as blocked in Activity), zeqqat_whoami returns the context, zeqqat_policy shows what is allowed on each instance, zeqqat_loop runs and saves loops (jobs that repeat), zeqqat_secret creates a random secret you never see, zeqqat_docs answers questions about Zeqqat, zeqqat_feedback suggests a better summary for a tool, zeqqat_check tests from the internet whether an address loads or a Dokploy server's port (22, 80, 443, 3000) is open, zeqqat_activity reads the activity log (what agents did, what was blocked). " +
      "Normal flow: search for a task (for example deploy), describe the tool you picked, then run it with the run tool for its kind (search says which) with the operationId, the instance name from the context, and inputs matching the tool's input schema. " +
      "Search, describe and run each need a reason: one line saying what the user asked you to do. Use exactly the same wording on every call you make for one request; Zeqqat groups those calls together in the activity log people use to audit the MCP URL. A call without a reason is refused.",
  },
  {
    id: "loops",
    page: "loops",
    title: "Loops",
    text:
      "A loop is a job that repeats and moves one number, its KPI. It has steps, laps (one run is a lap), lessons and versions. The person's own AI runs a lap by calling zeqqat_loop with action open and the loop's link or name; Zeqqat answers with the instructions for that lap, the lessons of earlier laps and any app that still has to be connected. " +
      "Zeqqat doesn't start laps by itself: the person pastes the loop's prompt into their AI, or puts it in that AI's own schedule. Kinds: growth keeps moving the KPI, goal stops at a target, guard holds the KPI and acts when it slips. " +
      "Read action guide before writing a loop, then save it with action save.",
  },
  {
    id: "workflow-steps",
    page: "loops",
    title: "Workflow steps in a loop",
    text:
      "A workflow step is a fixed list of tool calls that Zeqqat makes itself, in order, with no AI in between, passing one app's answer to the next, for example Umami's top pages into another app. Every call goes through the same policy as a call the agent makes, and shows in Activity. " +
      "Reads are tried again when they fail for a moment. A call that may have changed something is never sent twice: if Zeqqat can't tell whether it went through, the run stops, says so and asks. When a step fails, the answer lists what was done, what wasn't and what is unsure. A run is saved, so it goes on after a restart. Everything a lap changed is on its Laps tab and in action view: the tool, the app, what was sent and what came back. " +
      "The first time a loop is about to change something, Zeqqat asks the person once.",
  },
  {
    id: "sharing-loops",
    page: "loops",
    title: "Sharing and copying a loop",
    text:
      "A loop is private until its owner makes it public. The public page shows its steps, KPI and instructions, never the owner's values, instances, laps or lessons. Copying makes a private loop in the copier's account that runs only on their own apps under their own policies.",
  },
  {
    id: "feedback",
    page: "tools",
    title: "Improving tool summaries",
    text:
      "zeqqat_search matches each word of a query on its own, against a tool's operationId, summary, path and tags, plus keywords learned from earlier searches: when a search missed a tool and the agent then ran it in the same request, the search's plain words are recorded, and once two requests used a word it finds that tool. " +
      "When a summary made a tool hard to find or pick, call zeqqat_feedback after the task with the operationId and the one-line summary you would have wanted (10 to 120 characters, plain text). The integration's publisher reviews it; nothing changes until they accept, and then everyone using that integration gets it.",
  },
  {
    id: "context",
    page: "tools",
    title: "The context object",
    text:
      "Every tool result starts with a context object: currentAccount (the account, a person or an organization, that owns this MCP URL, with its workspace and the MCP URL's name, id and address), the integrations this MCP URL reaches with their instances, and a notice. zeqqat_whoami adds currentUser (the person you act for, who may be working in someone else's account), the workspace's dashboard link and the Zeqqat version. " +
      "account has a username and a type: personal (one person, the only owner) or organization (owned by a group with owners). It is the owner of the MCP URL, not necessarily the person calling. " +
      "Each integration is named @author/slug, which tells you whose tool set it is, and carries toolCount, how many tools it has. zeqqat_whoami also lists its categories, the kinds of tools it has (for example application, docker, project); search a category to see its tools. zeqqat_whoami also carries zeqqat: the version of Zeqqat answering, the latest release, and updateAvailable, so you can tell the user when their install is behind. " +
      "Instance names are chosen by the user, for example prod or staging. " +
      "An integration that is not listed is not connected: tell the user, they can add it in the Zeqqat dashboard.",
  },
  {
    id: "run",
    page: "tools",
    title: "Running a tool",
    text:
      "There is one run tool per kind: zeqqat_read, zeqqat_create, zeqqat_edit and zeqqat_delete, so people can let their agent run reads without asking and ask before edits or deletes. Search and describe say each tool's kind and the run tool to use (runWith); a tool sent through the wrong one is refused and the error names the right one. " +
      "Call it with name (the operationId from search, for example application.deploy), instance (an instance name from the context) and inputs. " +
      "The instance decides which integration's tool runs, so the operationId is enough. The full canonical name @author/integration.http.action also works. " +
      "If a required input is missing, the call fails and lists what is missing. Use zeqqat_describe to see the input schema first.",
  },
  {
    id: "permissions",
    page: "permissions",
    title: "Why a call was denied",
    text:
      "Each instance on an MCP URL either has a policy attached or allows tools by kind (read, create, edit, delete). " +
      "With a policy, only the tools on its allow list can run; everything else is denied, including tools a later spec adds. Without one, the MCP URL allows whole kinds. " +
      "On top of either, the caller's role limits by kind: admin can do everything, member cannot delete, viewer can only read. Public MCP URLs are always read only. " +
      "Each instance's policySummary in zeqqat_whoami says what is allowed; zeqqat_policy returns the full allow list; zeqqat_search marks each tool with allowedOn, the instances it can run on. " +
      "A denied call was not sent. Tell the user; a workspace admin can change it in MCP URLs. Policies are edited in Policies by the account's owner: the one owner of a personal account, or an owner of an organization.",
  },
  {
    id: "policies",
    page: "permissions",
    title: "What a policy is",
    text:
      "A policy is an explicit list of tools (operationIds) an agent may run. It is owned by an account and written for one integration, so its name reads @username/integration.policy.name, for example @gaita/coolify.policy.read_plus_deploy. " +
      "It is attached to an instance inside an MCP URL, one policy per instance. It works on any instance whose integration has the same spec, whoever imported it. " +
      "Policies can be public: anyone can copy one into their own account. A copy is theirs and never changes when the original does; they get an update note instead. " +
      "A policy records the spec release it was written for; when the spec changes, the dashboard warns the owner to review it.",
  },
  {
    id: "add",
    page: "apps",
    title: "Add an app",
    text:
      "How to add or connect an app to Zeqqat: the person opens the workspace's link (zeqqat_whoami, currentAccount.workspace.dashboard) with /apps/add at the end, picks the app, and gives its address and a key there, or signs in. Keys go on that page, never in the chat. " +
      `Supported apps ready to add: ${BUILT_IN.map((a) => a.name).join(", ")}. Another app that has an OpenAPI spec is added with zeqqat_import and the link to its spec; one that has a remote MCP server is added on the same page from its MCP link. ` +
      "Once added, it shows in zeqqat_whoami and its tools in zeqqat_search. Only a workspace admin can add apps.",
  },
  {
    id: "instances",
    page: "apps",
    title: "Integrations and instances",
    text:
      "An integration is a tool set imported from an API spec, owned by an account, for example @zeqqat/coolify. An instance is one server of that integration with its own credentials, named by the user. " +
      "Each instance uses exactly one tool set, chosen by a person when the instance is added, so an agent never picks whose tools run against a server. " +
      "If an instance name is not found, check the instance names in the context; the user adds instances in the dashboard under Apps.",
  },
  {
    id: "mcp-urls",
    page: "permissions",
    title: "MCP URLs and turn-off dates",
    text:
      "An MCP URL is zeqqat.com/<username>/mcp/<name>/<id>, belonging to one workspace. It decides which instances an agent can reach and what it may do on each. " +
      "An MCP URL can be replaced. During the warning period every result carries a notice with the new URL and the cutoff date; tell the user to switch. After the cutoff the MCP URL lists no tools. " +
      "When a workspace moves from a personal account to an organization, its MCP URLs get new addresses. The old URL keeps working and every result carries a notice with the new one; tell the user to update the connector.",
  },
  {
    id: "errors",
    page: "errors",
    title: "Common errors",
    text:
      "No instance called X: the instance name is wrong; use one from the context. " +
      "No tool called X: search again, or the tool is not part of this instance's integration. " +
      "Ambiguous tool name: two integrations share the operationId; pass the instance or the canonical name. " +
      "HTTP errors from the instance are passed through with the status code; secrets in responses are removed before you see them.",
  },
  {
    id: "setup-token",
    page: "self-host",
    title: "Self-hosting and the setup token",
    text:
      "A person can run Zeqqat on their own server with Docker, Coolify or Dokploy. A new self-hosted install has no owner until someone makes the first account, and that takes its setup token, so a stranger can't take it first. " +
      "The token is the value of ZEQQAT_SETUP_TOKEN in the install's settings. If that isn't set, Zeqqat makes one and prints it in its log at every start, on the line that says Setup token, until the first account exists: docker compose logs zeqqat | grep 'Setup token'. Installed from zeqqat.com, it is on the person's Self-host page there. " +
      "The person pastes it into the sign-in page once. Never ask for it in the chat and don't print it: say where it is. After the first account it does nothing, and everyone else joins with an invite.",
  },
  {
    id: "secret-handles",
    page: "secrets",
    title: "Secret handles",
    text:
      "You never see secrets through Zeqqat. When a result contains one (a database password, an API token, an env var such as DATABASE_URL), it arrives as a handle like {{zq_secret_ab12cd34ef56gh78}} instead of the value. " +
      "To use the secret, put the handle in a later run tool input, alone or inside a string, and Zeqqat fills in the real value just before the request goes out. For example, to copy a database URL into an app: env set to DATABASE_URL=postgresql://app:{{zq_secret_...}}@db:5432/app. " +
      "Never ask the user to paste a secret into the chat; use a handle. Handles expire after 30 minutes; read the value again for a fresh one.",
  },
  {
    id: "new-secrets",
    page: "secrets",
    title: "Creating new secrets",
    text:
      "When a task needs a new password or key (a database password, a session secret, an encryption key), call zeqqat_secret. It returns a handle for a fresh random value. kind password gives letters and digits (length in characters, default 32); kind base64 or hex gives random bytes (base64 with length 32 is a typical signing key). " +
      "Use the same handle everywhere the same value is needed, for example as databasePassword in postgres.create and inside DATABASE_URL in the app's env. The value is stored only where you write it; Zeqqat deletes its copy when the handle expires.",
  },
  {
    id: "secret-rules",
    page: "secrets",
    title: "Where handles work",
    text:
      "A handle only resolves in fields meant for secrets: an env block (env, previewEnv, buildArgs, buildSecrets) or a field whose name says it holds a secret (password, token, key, secret). Anywhere else, such as a webhook URL, a notification target or a description, the call is refused. " +
      "A handle works only on the MCP URL it came from, and on one instance: the one its value came from, or for a zeqqat_secret handle, the first instance it is used on. An unknown or expired handle is refused with nothing sent. When handles were filled in, the result starts with \"Filled in N secrets before sending\", so you know the app got the real values.",
  },
];

export type DocPassage = { title: string; page: string; section: string; text: string; url: string };

export function docUrl(page: string, section?: string): string {
  return `${publicUrl()}/i/docs/${page}${section ? `#${section}` : ""}`;
}

function toPassage(s: DocSection): DocPassage {
  return { title: s.title, page: s.page, section: s.id, text: s.text, url: docUrl(s.page, s.id) };
}

export function docsIndex(): { title: string; section: string }[] {
  return AGENT_DOCS.map((s) => ({ title: s.title, section: s.id }));
}

// The best few sections for a question, ranked by Postgres full-text
// search over title and text. The sections travel as one jsonb parameter.
// websearch_to_tsquery ANDs every word, which a natural question rarely
// satisfies, so its terms are ORed and ts_rank decides the order.
export async function searchDocs(question: string, limit = 3): Promise<DocPassage[]> {
  const docs = AGENT_DOCS.map((s) => `${s.title}. ${s.text}`);
  const result = await db.execute<{ idx: string }>(sql`
    select d.idx
    from jsonb_array_elements_text(${JSON.stringify(docs)}::jsonb) with ordinality as d(body, idx)
    cross join lateral (
      select replace(websearch_to_tsquery('english', ${question})::text, ' & ', ' | ')::tsquery as query
    ) t
    where to_tsvector('english', d.body) @@ t.query
    order by ts_rank(to_tsvector('english', d.body), t.query) desc, d.idx
    limit ${limit}
  `);
  return result.rows.map((r) => toPassage(AGENT_DOCS[Number(r.idx) - 1])).filter(Boolean);
}

export function docSection(id: string): DocPassage | null {
  const s = AGENT_DOCS.find((d) => d.id === id);
  return s ? toPassage(s) : null;
}

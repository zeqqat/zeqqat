import { eq } from "drizzle-orm";
import { db } from "../db";
import { workspace } from "../db/schema";
import type { McpContext } from "./mcp-auth";
import { allowedKinds, buildContext, reachableInstances, type ZeqqatContext } from "./mcp-context";
import { rateLimit } from "./rate-limit";
import { CHAT_HEADER, chatAppFrom, chatIdFrom, newChatId, withApp } from "./chat-session";
import { MODEL_DESCRIPTION, normalizeModel, normalizeReason, REASON_DESCRIPTION, REASON_MISSING, REASON_REQUIRED, resolveRequest } from "./requests";
import { builtinAction } from "./tool-names";
import {
  OLD_RUN_NAME,
  RUN_KINDS,
  RUN_TOOL,
  type RunKind,
  TOOL_NAMES,
  toolCheck,
  toolActivity,
  toolDescribe,
  toolDocs,
  toolFeedback,
  toolImport,
  toolPolicy,
  toolRun,
  toolLoops,
  toolLoopsViaRun,
  toolSearch,
  toolSecret,
  toolWhoami,
} from "./mcp-tools";
import { toolError, type ToolResult } from "./executor";
import { loopReason, openLapFor } from "./loops/runtime";
import { LOOP_INPUT_SCHEMA, LOOP_TOOL_TEXT } from "./loops/tool";
import { clientSays, noteClientInfo, recordAgentEvent } from "./agent-live";
import { acceptsEventStream, agentLabel, behindNotice, noteCurrentTools, rememberToolsSeen, seenKeyFor, shouldAnnounce, startOnCurrentTools, toolParts, toolsFingerprint, withListChanged } from "./tools-changed";
import { publicUrl } from "./env";
import { APP_VERSION } from "./version";
import { SUPPORTED_LEGACY_VERSIONS, SUPPORTED_MODERN_VERSIONS } from "./mcp-versions";

// The MCP JSON-RPC handler behind every connection URL
// (/<org>/mcp/<name>/<id>). The route resolves who is calling (or answers
// 401) before handing over; this file never decides access.

// `version` is the Zeqqat release (package.json), not the protocol
// version, so a self-hoster's bug report says which release they run.
// icons (MCP 2025-11-25+) let clients show the Zeqqat logo next to the
// connector and each tool call. Served from this install's own URL so a
// self-hosted server needs nothing from zeqqat.com.
// No public URL configured means no icons, never a failed call.
function mcpIcons() {
  let base: string;
  try {
    base = publicUrl().replace(/\/$/, "");
  } catch {
    return [];
  }
  // Square, blue to the edges: agents round the corners themselves, and a
  // rounded icon left white corners in Claude. PNGs first: some agents
  // don't draw an SVG icon.
  return [
    { src: `${base}/zeqqat-square-512.png`, mimeType: "image/png", sizes: ["512x512"] },
    { src: `${base}/zeqqat-square-256.png`, mimeType: "image/png", sizes: ["256x256"] },
    { src: `${base}/zeqqat-square.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
  ];
}
const serverInfo = () => ({ name: "zeqqat", title: "Zeqqat", version: APP_VERSION, icons: mcpIcons(), websiteUrl: siteUrl() });
function siteUrl() {
  try {
    return publicUrl().replace(/\/$/, "");
  } catch {
    return "https://zeqqat.com";
  }
}

// Claude Code cuts server instructions (and each tool description) at
// 2,048 characters; stay under it.
const MAX_INSTRUCTIONS = 2000;

// Every description ends with this, because clients may defer tools and
// drop instructions: whichever tool the model loads first, it learns
// where the context is.
const CONTEXT_HINT = " If you haven't seen the Zeqqat context in this conversation, call zeqqat_whoami first.";

// On search, describe and run it is required (lib/requests.ts); on the
// others it is optional and only groups the call into the request.
const REASON = { type: "string", description: REASON_DESCRIPTION } as const;
// Next to the reason on search, describe and the run tools: which LLM.
const MODEL = { type: "string", description: MODEL_DESCRIPTION } as const;
const REASON_OPTIONAL = {
  type: "string",
  description:
    "Optional. The same one-line reason you used on this request's other calls, so this call shows with them.",
} as const;

// The context object's shape, declared in every tool's outputSchema.
const CONTEXT_SCHEMA = {
  type: "object",
  properties: {
    zeqqat: {
      type: "object",
      description: "The Zeqqat build answering, and whether a newer one is out. Only from zeqqat_whoami.",
      properties: { version: { type: "string" }, latest: { type: "string" }, updateAvailable: { type: "boolean" } },
      required: ["version"],
    },
    currentUser: {
      type: ["object", "null"],
      description: "The person you are acting for. Null on a public MCP URL, where nobody signs in. Only from zeqqat_whoami.",
      properties: {
        name: { type: "string", description: "Their display name." },
        username: { type: ["string", "null"], description: "Their Zeqqat username, without the @." },
      },
    },
    currentAccount: {
      type: "object",
      description:
        "The account that owns this workspace and MCP URL: a person (personal) or an organization. Not necessarily the current user, who may be working in someone else's account.",
      properties: {
        username: { type: "string", description: "The account's username, without the @." },
        type: { type: "string", enum: ["personal", "organization"] },
        dashboard: {
          type: "string",
          description: "Link to this account's page in the Zeqqat dashboard, which lists its workspaces. Only from zeqqat_whoami.",
        },
        workspace: {
          type: "object",
          description: "The workspace inside that account that this MCP URL belongs to.",
          properties: {
            name: { type: "string" },
            dashboard: {
              type: "string",
              description: "Link to this workspace in the Zeqqat dashboard. Give it to the user when they ask where to see something. Only from zeqqat_whoami.",
            },
            mcpUrl: {
              type: ["object", "null"],
              description: "The MCP URL you are connected through. Several can share a name; the id tells them apart.",
              properties: {
                name: { type: "string" },
                id: { type: "string", description: "Its short id, the last part of the URL." },
                url: { type: "string" },
              },
            },
          },
          required: ["name"],
        },
      },
      required: ["username", "type", "workspace"],
    },
    integrations: {
      type: "array",
      description: "The tool sets this MCP URL reaches, each with the instances (servers) it can call.",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "@publisher/slug" },
          title: { type: "string" },
          toolCount: { type: "integer" },
          categories: { type: "array", items: { type: "string" }, description: "What kinds of tools it has. Only from zeqqat_whoami." },
          instances: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "Pass this as the instance to the run tools." },
                account: { type: "string", description: "Whose it really is." },
                policy: { type: ["string", "null"], description: "The policy attached here, if any." },
                policySummary: { type: "string", description: "What you may do on this instance." },
              },
              required: ["name"],
            },
          },
        },
        required: ["name", "instances"],
      },
    },
    missing: { type: "string", description: "What to tell the user when they need an integration that isn't here." },
    more: { type: "string", description: "Which tool gives what this short context leaves out." },
    notice: { type: ["string", "null"], description: "A warning to pass on, e.g. this MCP URL turns off on a date." },
  },
  required: ["currentAccount", "integrations"],
} as const;

// structuredContent is always { context, result }. Only true must-haves
// are required: a result that fails validation counts as a failed call.
//
// Only zeqqat_whoami declares the full context schema. Every other tool
// carries the slim one its results really have: repeating the full schema
// in all 14 tools made it 70% of the tool list (42 of 60 KB), sent to
// every agent on every connect.
const SLIM_CONTEXT_SCHEMA = {
  type: "object",
  description: "Short context: the account, workspace, MCP URL and the integrations and instances it reaches. zeqqat_whoami returns the full one.",
} as const;

function outputSchema(result: Record<string, unknown>, opts: { full?: boolean } = {}) {
  return {
    type: "object",
    properties: { context: opts.full ? CONTEXT_SCHEMA : SLIM_CONTEXT_SCHEMA, result },
    required: ["context"],
  };
}

// One run tool per kind (lib/mcp-tools.ts RUN_KINDS), so agents can set
// "always allow" or "ask" per kind and every tool's annotations are true:
// read is read only, delete is destructive. tools/list offers read, create
// and edit only where this caller may use them somewhere on this MCP URL;
// zeqqat_delete is always offered, so a delete the policy doesn't allow is
// tried, refused by the executor and shown as blocked in Activity (people
// trust a gateway more when they can see what it stopped).
const RUN_TEXT: Record<RunKind, { title: string; what: string }> = {
  read: { title: "Run a read tool", what: "a read tool (changes nothing)" },
  create: { title: "Run a create tool", what: "a create tool (adds something new)" },
  edit: { title: "Run an edit tool", what: "an edit tool (changes something that exists, deploys, or sends a message)" },
  delete: { title: "Run a delete tool", what: "a delete tool (removes something or destroys data)" },
};
// Deletes are often not allowed. The agent still calls the tool when the
// user asks, so the user sees Zeqqat block it.
const DELETE_NOTE =
  " A delete the policy doesn't allow is refused by Zeqqat before anything reaches the app, and is recorded as blocked in Activity, where the user can see it. So sending one the user asked for is safe; tell them the result.";
const RUN_TOOLS = RUN_KINDS.map((kind) => ({
  name: RUN_TOOL[kind],
  title: RUN_TEXT[kind].title,
  annotations: {
    title: RUN_TEXT[kind].title,
    readOnlyHint: kind === "read",
    destructiveHint: kind === "delete",
    idempotentHint: kind === "read",
    openWorldHint: true,
  },
  description:
    `Run ${RUN_TEXT[kind].what} on one instance. zeqqat_search says each tool's kind and which run tool to use. name is the operationId, instance is an instance name from the context, inputs match the tool's input schema (see zeqqat_describe).` +
    (kind === "delete" ? DELETE_NOTE : "") +
    CONTEXT_HINT,
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string", description: `operationId of a ${kind} tool from zeqqat_search` },
      instance: { type: "string", description: "Instance name from the context, e.g. prod" },
      inputs: {
        type: "object",
        description:
          "The tool's inputs, matching its input schema. Secret values go in as handles ({{zq_secret_...}} from a result or zeqqat_secret), never typed out",
      },
      reason: REASON,
      model: MODEL,
    },
    required: ["name", "instance", "reason", "model"],
  },
  // Whatever the upstream endpoint returns.
  outputSchema: outputSchema({}),
}));

// Every tool has a title and readOnlyHint or destructiveHint, which
// Claude's Connectors Directory requires.
// Every name here must pass lib/tool-names.ts's rules;
// tests/regression/tools-list-names.test.ts checks what tools/list serves.
// Descriptions are front-loaded: the first sentence says when to use the
// tool, in case a client shows only the start.
export const TOOLS = [
  {
    name: TOOL_NAMES.search,
    title: "Search tools",
    annotations: { title: "Search tools", readOnlyHint: true, openWorldHint: false },
    description:
      "Find tools across every integration this MCP URL reaches (deploys, logs, apps, projects...). Always search before deciding a task can't be done. Returns operationIds, each with its kind, the run tool to use (zeqqat_read, zeqqat_create, zeqqat_edit or zeqqat_delete) and the instances it may run on." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: 'e.g. "deploy", "logs", "stop"' },
        limit: { type: "integer", minimum: 1, maximum: 25 },
        reason: REASON,
        model: MODEL,
      },
      required: ["query", "reason", "model"],
    },
    outputSchema: outputSchema({ type: "object", properties: { matches: { type: "array" } }, required: ["matches"] }),
  },
  {
    name: TOOL_NAMES.describe,
    title: "Describe a tool",
    annotations: { title: "Describe a tool", readOnlyHint: true, openWorldHint: false },
    description:
      "Inputs, outputs and permissions of one tool found with zeqqat_search. Pass its operationId, plus an instance if two integrations share the name." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "operationId from zeqqat_search, e.g. application.deploy" },
        instance: { type: "string", description: "Optional instance name from the context" },
        reason: REASON,
        model: MODEL,
      },
      required: ["name", "reason", "model"],
    },
    outputSchema: outputSchema({ type: "object" }),
  },
  ...RUN_TOOLS,
  {
    name: TOOL_NAMES.loop,
    title: "Run a loop",
    // A loop's workflows can change the user's apps, deletes included where
    // the policy allows them, so the agent app is told the most they may do.
    annotations: { title: "Run a loop", ...{ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
    description: LOOP_TOOL_TEXT + CONTEXT_HINT,
    inputSchema: LOOP_INPUT_SCHEMA,
    outputSchema: outputSchema({ type: "object" }),
  },
  {
    name: TOOL_NAMES.whoami,
    title: "Show context",
    annotations: { title: "Show context", readOnlyHint: true, openWorldHint: false },
    description:
      "Call first: returns the Zeqqat context. Which integrations and instances this MCP URL reaches, and what you may do on each. " +
      "currentUser is the person you are acting for. currentAccount is the account (a person or an organization) that owns this workspace and MCP URL; it is not necessarily the current user, who may be working in someone else's account.",
    inputSchema: { type: "object", properties: { reason: REASON_OPTIONAL } },
    outputSchema: outputSchema({}, { full: true }),
  },
  {
    name: TOOL_NAMES.policy,
    title: "Show permissions",
    annotations: { title: "Show permissions", readOnlyHint: true, openWorldHint: false },
    description:
      "What you may do on each instance: the policy attached to it (its full allow list of tools) or the kinds allowed. Use it before telling the user something can't be done." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        instance: { type: "string", description: "Optional instance name from the context" },
        reason: REASON_OPTIONAL,
      },
    },
    outputSchema: outputSchema({ type: "object", properties: { policies: { type: "array" } }, required: ["policies"] }),
  },
  {
    name: TOOL_NAMES.secret,
    title: "Create a secret",
    annotations: {
      title: "Create a secret",
      ...{ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    description:
      "Create a random secret (a database password, a signing key) without ever seeing it. Returns a handle like {{zq_secret_...}} to put in run tool inputs, where Zeqqat fills in the value. Use it whenever a task needs a new password or key." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["password", "base64", "hex"],
          description:
            "password: letters and digits, length in characters (default). base64 or hex: length in random bytes",
        },
        length: { type: "integer", minimum: 16, maximum: 128, description: "Default 32" },
        reason: REASON,
      },
      required: ["reason"],
    },
    outputSchema: outputSchema({ type: "object", properties: { handle: { type: "string" } }, required: ["handle"] }),
  },
  {
    name: TOOL_NAMES.import,
    title: "Import an app's API",
    annotations: {
      title: "Import an app's API",
      ...{ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    description:
      "Add an app (an API) to this account from a link to its OpenAPI spec, JSON or YAML, plus optionally its docs. Zeqqat turns every endpoint into a tool under @<account>/<app>. Running it again with the same link updates the app. Workspace admins only." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        spec_url: {
          type: "string",
          description: "Link to the raw OpenAPI 3 spec file, e.g. https://example.com/openapi.json",
        },
        docs_url: { type: "string", description: "Optional link to the app's API docs" },
        name: { type: "string", description: "Optional display name; defaults to the spec's title" },
        reason: REASON,
      },
      required: ["spec_url", "reason"],
    },
    outputSchema: outputSchema({
      type: "object",
      properties: { integration: { type: "string" } },
      required: ["integration"],
    }),
  },
  {
    name: TOOL_NAMES.feedback,
    title: "Suggest a tool summary",
    annotations: {
      title: "Suggest a tool summary",
      ...{ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    description:
      "Suggest a better one-line summary for a tool, after finishing the user's task, when its summary made it hard to find or pick: a search missed it, or you took a long way. The integration's publisher reviews it; nothing changes until they accept." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "operationId from zeqqat_search, e.g. deployment.queueList" },
        instance: { type: "string", description: "Optional instance name, if two integrations share the operationId" },
        summary: {
          type: "string",
          description:
            "The summary you would have wanted: one line of plain text, 10 to 120 characters, saying what the tool answers",
        },
        note: { type: "string", description: "Optional: what you searched for or tried first" },
        reason: REASON,
      },
      required: ["name", "summary", "reason"],
    },
    outputSchema: outputSchema({
      type: "object",
      properties: { suggestion: { type: "string" } },
      required: ["suggestion"],
    }),
  },
  {
    name: TOOL_NAMES.check,
    title: "Check an address",
    annotations: { title: "Check an address", readOnlyHint: true, openWorldHint: true },
    description:
      "Check from the internet (where Zeqqat runs, not from your sandbox) whether an address loads, or whether a port on a connected server is open. Use it before telling a user something is live, and to explain why it isn't. address returns live, certificate_not_ready (retry in a minute), error_page (wired wrong), unreachable (the cloud firewall blocks it) or not_found. instance plus port (22, 80, 443 or 3000) says open or closed; it needs a connected Dokploy, which knows its server's address." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string", description: "A hostname or http(s) URL, e.g. zeqqat-abc-1-2-3-4.sslip.io" },
        instance: { type: "string", description: "With port: a Dokploy instance name from the context" },
        port: {
          type: "integer",
          enum: [22, 80, 443, 3000],
          description: "With instance: the port to check on that server's public IP",
        },
        reason: REASON_OPTIONAL,
      },
    },
    outputSchema: outputSchema({ type: "object" }),
  },
  {
    name: TOOL_NAMES.activity,
    title: "Show activity",
    annotations: { title: "Show activity", readOnlyHint: true, openWorldHint: false },
    description:
      "The audit log: what agents did through Zeqqat in this workspace. Without request, lists recent requests (who asked, which agent, how many calls, what was blocked or failed). With request (an id from that list), lists that request's calls. Use it when the user asks what you or another agent did, or wants to see the audit log. When you show requests to the user, give each one its own link from the result (open it: ...), not only the link to all activity." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 50, description: "How many recent requests to list (default 10)" },
        request: { type: "string", description: "A request id from an earlier zeqqat_activity result, to see its calls" },
        reason: REASON_OPTIONAL,
      },
    },
    outputSchema: outputSchema({ type: "object" }),
  },
  {
    name: TOOL_NAMES.docs,
    title: "Read Zeqqat docs",
    annotations: { title: "Read Zeqqat docs", readOnlyHint: true, openWorldHint: false },
    description:
      "Answers questions about how Zeqqat works: why a call was denied, permissions, integrations, instances, MCP URLs, errors. Pass a question; returns short passages." +
      CONTEXT_HINT,
    inputSchema: {
      type: "object",
      properties: {
        question: { type: "string", description: 'e.g. "why was my call denied"' },
        section: { type: "string", description: "Optional section id from a previous answer" },
        reason: REASON_OPTIONAL,
      },
    },
    outputSchema: outputSchema({ type: "object", properties: { passages: { type: "array" } }, required: ["passages"] }),
  },
];

function jsonRpcError(id: unknown, code: number, message: string, status = 200) {
  return Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, { status });
}

function jsonRpcResult(id: unknown, result: Record<string, unknown>) {
  return Response.json({
    jsonrpc: "2.0",
    id,
    result: { resultType: "complete", ...result, _meta: { "io.modelcontextprotocol/serverInfo": serverInfo() } },
  });
}

// Pure: the server instructions from the context. Plain sentences first
// (some clients cut long text), then the context itself as JSON. A sunset
// notice goes first so it survives any truncation.
export function instructionsFrom(context: ZeqqatContext, callerRole: McpContext["callerRole"]): string {
  // Cutting the text mid-JSON would hand the model a broken context, so
  // when it doesn't fit, drop detail instead: first the per-instance
  // permissions, then the instance lists. zeqqat_whoami has it all.
  for (const candidate of [context, withoutPermissions(context), withoutInstances(context)]) {
    const text = instructionsText(candidate, callerRole);
    if (text.length <= MAX_INSTRUCTIONS) return text;
  }
  return instructionsText(withoutInstances(context), callerRole).slice(0, MAX_INSTRUCTIONS);
}

function withoutPermissions(context: ZeqqatContext): ZeqqatContext {
  return {
    ...context,
    integrations: context.integrations.map((g) => ({
      ...g,
      instances: g.instances.map((i) => ({ ...i, policySummary: "See zeqqat_whoami or zeqqat_policy." })),
    })),
  };
}

function withoutInstances(context: ZeqqatContext): ZeqqatContext {
  return {
    ...context,
    integrations: context.integrations.map((g) => ({
      ...g,
      title: `${g.title} (${g.instances.length} instances, call zeqqat_whoami for the list)`,
      instances: [],
    })),
  };
}

function instructionsText(context: ZeqqatContext, callerRole: McpContext["callerRole"]): string {
  const reach = context.integrations.length
    ? context.integrations
        .map(
          (g) =>
            `${g.name}, ${g.toolCount} tools (${g.instances.map((i) => i.name).join(", ") || "instances listed by zeqqat_whoami"})`,
        )
        .join("; ")
    : "nothing yet";
  const who = callerRole === "public" ? " Public MCP URL: read only." : "";
  const text =
    `${context.notice ? `${context.notice} ` : ""}Zeqqat MCP gateway. MCP URL "${context.currentAccount.workspace.mcpUrl?.name ?? ""}" in workspace "${context.currentAccount.workspace.name}", owned by the ${context.currentAccount.type} account @${context.currentAccount.username}. Reaches: ${reach}.${who} ` +
    `Flow: zeqqat_search, zeqqat_describe, then zeqqat_read/create/edit/delete (the tool's kind) with an operationId and an instance. Search, describe and run need a one-line reason saying what the user asked for, worded the same on every call for one request. Secrets never reach you: results show handles like {{zq_secret_...}}, which you pass back in run tool inputs, and zeqqat_secret creates new ones. Loops and /loops/ links: zeqqat_loop. ` +
    `Context: ${JSON.stringify({ context })}`;
  return text;
}

async function buildInstructions(ctx: McpContext): Promise<string> {
  return instructionsFrom(await buildContext(ctx), ctx.callerRole);
}

// Pure: one tool's result as an MCP result (project doc
// mcp-context-and-policy-v1, section 2). Clients differ on what reaches
// the model (Claude Code shows structuredContent on success and content on
// errors; others show content), so the context is in both. Errors carry
// no structuredContent: Cursor validates even error results against the
// success schema, and Claude Code drops it on errors anyway.
//
// Only zeqqat_whoami (full) sends the whole context. Every other result
// carries the slim one (resultContext): who and where, what it reaches,
// and which tool gives the rest. The model keeps the conversation, so
// repeating policies and notes on every call only costs tokens and buries
// the answer under JSON in the agent's tool panel.
export function shapeResult(context: ZeqqatContext, result: ToolResult, opts: { full?: boolean } = {}) {
  if (!opts.full) context = resultContext(context);
  const content = [
    { type: "text", text: opts.full ? JSON.stringify({ context }) : contextLine(context) },
    { type: "text", text: result.text },
    ...(context.notice ? [{ type: "text", text: context.notice }] : []),
  ];
  if (!result.ok) return { content, isError: true };
  return { content, structuredContent: { context, result: result.data ?? null } };
}

// Pure: the slim context every non-whoami result carries. Instance names
// stay (the run tools need them); policies, the missing-integration note
// and anything whoami-only go, replaced by a pointer to where they are.
export const MORE =
  "Call zeqqat_whoami for the current user, version, dashboard links, tool categories and how to add an integration; zeqqat_policy for what you may do on each instance.";

export function resultContext(context: ZeqqatContext): ZeqqatContext {
  const { workspace } = context.currentAccount;
  return {
    currentAccount: {
      username: context.currentAccount.username,
      type: context.currentAccount.type,
      workspace: { name: workspace.name, mcpUrl: workspace.mcpUrl },
    },
    integrations: context.integrations.map((g) => ({
      name: g.name,
      title: g.title,
      toolCount: g.toolCount,
      instances: g.instances.map((i) => ({ name: i.name })),
    })),
    // With nothing connected, how to add the first app is the one thing to know.
    ...(context.integrations.length === 0 && context.missing ? { missing: context.missing } : {}),
    more: MORE,
    notice: context.notice,
  };
}

// Pure: the slim context as one line of text, the first content block.
export function contextLine(context: ZeqqatContext): string {
  const a = context.currentAccount;
  const url = a.workspace.mcpUrl ? `, MCP URL ${a.workspace.mcpUrl.name} (${a.workspace.mcpUrl.id})` : "";
  const reach = context.integrations.length
    ? context.integrations
        .map((g) => `${g.title} (${g.name}, ${g.toolCount} tools)${g.instances.length ? ` on ${g.instances.map((i) => i.name).join(", ")}` : ""}`)
        .join("; ")
    : "no integrations";
  return `Zeqqat: @${a.username}, workspace ${a.workspace.name}${url}. Reaches ${reach}. ${context.integrations.length === 0 && context.missing ? `${context.missing} ` : ""}${context.more ?? MORE}`;
}

async function handleToolsCall(base: McpContext, id: unknown, params: any) {
  const name = params?.name;
  const args = params?.arguments ?? {};

  // The reason groups calls into requests on the Activity page. Search,
  // describe and run refuse to run without one; nothing is logged, since
  // nothing happened, and the agent calls again with it set.
  const action = typeof name === "string" ? builtinAction(name) : null;
  // A loop's calls share the lap's reason when the agent gives none. A run
  // tool called with the name zeqqat_loop is the same call from an agent
  // whose tool list is older than zeqqat_loop (lib/mcp-tools.ts).
  const viaRun = action && (RUN_KINDS as readonly string[]).includes(action) && args.name === TOOL_NAMES.loop;
  const loopArgs = name === TOOL_NAMES.loop ? args : viaRun ? (args.inputs ?? {}) : null;
  const reason = normalizeReason(args.reason) ?? (loopArgs ? normalizeReason(await loopReason(base, loopArgs)) : null);
  if (!reason && action && REASON_REQUIRED.has(action)) {
    return jsonRpcResult(id, shapeResult(await buildContext(base), { ok: false, text: REASON_MISSING }));
  }
  const known = (Object.values(TOOL_NAMES) as string[]).includes(name);
  const requestId =
    reason && known
      ? await resolveRequest({
          userId: base.userId,
          oauthClientId: base.oauthClientId,
          connectionId: base.connectionId,
          reason,
          chatId: base.chatId,
          clientApp: base.clientApp,
          model: normalizeModel(args.model),
        })
      : null;
  // What the agent runs while it has a lap open belongs to that lap.
  const loopLapId = known && base.userId ? await openLapFor(base).catch(() => null) : null;
  const ctx: McpContext = { ...base, reason, requestId, loopLapId };

  let result: ToolResult;
  if (viaRun) {
    result = await toolLoopsViaRun(ctx, action as RunKind, args);
    return jsonRpcResult(id, shapeResult(await buildContext(ctx), result));
  }
  switch (name) {
    case TOOL_NAMES.loop:
      result = await toolLoops(ctx, args);
      break;
    case TOOL_NAMES.search:
      result = await toolSearch(ctx, args);
      break;
    case TOOL_NAMES.describe:
      result = await toolDescribe(ctx, args);
      break;
    case TOOL_NAMES.runRead:
      result = await toolRun(ctx, "read", args);
      break;
    case TOOL_NAMES.runCreate:
      result = await toolRun(ctx, "create", args);
      break;
    case TOOL_NAMES.runEdit:
      result = await toolRun(ctx, "edit", args);
      break;
    case TOOL_NAMES.runDelete:
      result = await toolRun(ctx, "delete", args);
      break;
    case OLD_RUN_NAME:
      // Split into one tool per kind in v0.8.0; an agent that cached the old
      // list is told what to use instead.
      result = toolError("zeqqat_run is now one tool per kind: zeqqat_read, zeqqat_create, zeqqat_edit and zeqqat_delete. zeqqat_search says which to use for each tool. Reconnect Zeqqat if your agent doesn't list them.");
      break;
    case TOOL_NAMES.whoami:
      result = await toolWhoami(ctx);
      break;
    case TOOL_NAMES.docs:
      result = await toolDocs(ctx, args);
      break;
    case TOOL_NAMES.policy:
      result = await toolPolicy(ctx, args);
      break;
    case TOOL_NAMES.secret:
      result = await toolSecret(ctx, args);
      break;
    case TOOL_NAMES.feedback:
      result = await toolFeedback(ctx, args);
      break;
    case TOOL_NAMES.import:
      result = await toolImport(ctx, args);
      break;
    case TOOL_NAMES.check:
      result = await toolCheck(ctx, args);
      break;
    case TOOL_NAMES.activity:
      result = await toolActivity(ctx, args);
      break;
    default:
      // Unknown tool: the caller invoked something that doesn't exist —
      // that's "you called me wrong" (spec section 8), a JSON-RPC error,
      // not a tool result.
      return jsonRpcError(id, -32602, `Unknown tool "${name}"`);
  }

  // Built after the tool ran, so it reflects the state the call saw.
  // whoami always gets the full list, never the shortened one.
  const full = name === TOOL_NAMES.whoami;
  const context = await buildContext(ctx, { full });
  return jsonRpcResult(id, shapeResult(context, result, { full }));
}

// Same body and headers for every connection path, whether it exists or
// not (naming doc v2, section 8), so probing reveals nothing.
export function unauthorized(resourceMetadataUrl: string) {
  // Has to be a real 401 with WWW-Authenticate, not a 200 wrapping a
  // JSON-RPC error: that header is what makes an MCP client show "sign in
  // required" and start OAuth at all.
  return Response.json(
    { error: "invalid_token", error_description: "Authentication required" },
    {
      status: 401,
      headers: { "www-authenticate": `Bearer error="invalid_token", resource_metadata="${resourceMetadataUrl}"` },
    },
  );
}

// After a connection's cutoff (naming doc v2, section 6): connecting still
// works, so the model can explain, but no tools are listed and any call
// gets the message. No sign-in needed, there is nothing left to protect.
export async function serveSunset(request: Request, message: string) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonRpcError(null, -32700, "Parse error", 400);
  }
  const id = body?.id;
  if (id === undefined) return new Response(null, { status: 204 });
  if (body?.method === "initialize") {
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: SUPPORTED_LEGACY_VERSIONS[0],
        capabilities: { tools: { listChanged: true } },
        serverInfo: serverInfo(),
        instructions: message.slice(0, 500),
      },
    });
  }
  if (body?.method === "tools/list") return jsonRpcResult(id, { tools: [], ttlMs: 60_000, cacheScope: "private" });
  if (body?.method === "tools/call") {
    return jsonRpcResult(id, { content: [{ type: "text", text: message }], isError: true });
  }
  return jsonRpcError(id, -32601, message);
}

// The tools this caller gets: the built-ins, with only the run tools for
// kinds they may use somewhere on this MCP URL, plus zeqqat_delete always
// (a refused delete is logged as blocked, see RUN_TOOLS).
async function listTools(ctx: McpContext) {
  const kinds = await allowedKinds(await reachableInstances(ctx), ctx.callerRole);
  const hidden = new Set(RUN_KINDS.filter((k) => k !== "delete" && !kinds.has(k)).map((k) => RUN_TOOL[k]));
  const icons = mcpIcons();
  return TOOLS.filter((t) => !hidden.has(t.name)).map((t) => ({ ...t, icons }));
}

// The agent's Tools tab on the dashboard, which shows what changed in its
// tool list (the same changes the agent is told about).
async function changesUrl(ctx: McpContext): Promise<string | null> {
  if (!ctx.grantId) return null;
  const [ws] = await db.select({ slug: workspace.slug }).from(workspace).where(eq(workspace.id, ctx.workspaceId));
  return ws ? `${publicUrl()}/${ctx.organizationSlug}/${ws.slug}/agents/${ctx.grantId}?tab=tools` : null;
}

// Who "this agent" is for remembering its tool list: the MCP URL, the
// person and the agent (public URLs: the rate key, which carries the IP).
function seenKey(ctx: McpContext, rateKey: string): string {
  return ctx.userId ? seenKeyFor(ctx.connectionId, ctx.userId, ctx.oauthClientId) : rateKey;
}

export async function serveMcp(request: Request, ctx: McpContext, rateKey: string) {
  ctx = { ...ctx, chatId: chatIdFrom(request) };
  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonRpcError(null, -32700, "Parse error", 400);
  }

  const method: string | undefined = body?.method;
  const id = body?.id;
  const isNotification = id === undefined;
  const says = clientSays(body?.params);
  ctx = { ...ctx, clientApp: says.app ?? chatAppFrom(request) };
  // Agents that never send initialize say it on every request: these two
  // open a session, so it isn't written on every call.
  if (ctx.grantId && (method === "initialize" || method === "server/discover" || method === "tools/list")) {
    await noteClientInfo(ctx.grantId, says).catch(() => {});
  }

  switch (method) {
    case "initialize": {
      // Legacy handshake (2025-11-25 and earlier), still answered for
      // dual-era compatibility.
      const requested = body?.params?.protocolVersion;
      const version = SUPPORTED_LEGACY_VERSIONS.includes(requested) ? requested : SUPPORTED_LEGACY_VERSIONS[0];
      // A new id per connection, so Activity can show which requests came
      // from one chat (lib/chat-session.ts). The agent sends it back on
      // every later request; nothing depends on it.
      return Response.json(
        {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: version,
            capabilities: { tools: { listChanged: true } },
            serverInfo: serverInfo(),
            instructions: await buildInstructions(ctx),
          },
        },
        { headers: { [CHAT_HEADER]: withApp(ctx.chatId ?? newChatId(), says.app) } },
      );
    }

    case "notifications/initialized":
      return new Response(null, { status: 204 });

    case "server/discover":
      // Clients that get an answer here may never send initialize, so the
      // instructions have to be here too.
      return jsonRpcResult(id, {
        supportedVersions: SUPPORTED_MODERN_VERSIONS,
        capabilities: { tools: { listChanged: true } },
        serverInfo: serverInfo(),
        instructions: await buildInstructions(ctx),
      });

    case "tools/list": {
      const tools = await listTools(ctx);
      const fresh = await rememberToolsSeen(seenKey(ctx, rateKey), toolsFingerprint(tools), toolParts(tools), APP_VERSION).catch(() => false);
      if (fresh && ctx.grantId) await recordAgentEvent(ctx.grantId, "tools", { detail: { version: APP_VERSION } }).catch(() => {});
      return jsonRpcResult(id, {
        tools,
        // Tenant-specific catalog, never cached publicly.
        ttlMs: 60_000,
        cacheScope: "private",
      });
    }

    case "tools/call": {
      if (isNotification) return new Response(null, { status: 204 });
      // tools/call is the only method that reaches an external API.
      if (!(await rateLimit(rateKey, 120, 60_000))) {
        return jsonRpcError(id, -32003, "Rate limit exceeded, retry shortly", 429);
      }
      // Is this agent working from an old tool list (an update, a policy
      // change)? Note what it should have, so the dashboard can tell, and
      // say so in this result: the agent tells the person to reconnect.
      // Calls are never blocked for it (lib/tools-changed.ts).
      const now = await listTools(ctx);
      const fp = toolsFingerprint(now);
      const parts = toolParts(now);
      const key = seenKey(ctx, rateKey);
      if (ctx.userId) {
        await startOnCurrentTools(key, ctx.oauthClientId, fp, parts, APP_VERSION).catch(() => {});
        const agent = await agentLabel(ctx.oauthClientId).catch(() => "your agent");
        const behind = await behindNotice(key, { fingerprint: fp, parts, version: APP_VERSION }, agent, await changesUrl(ctx)).catch(() => null);
        if (behind) ctx = { ...ctx, notice: [ctx.notice, behind].filter(Boolean).join(" ") };
      }
      await noteCurrentTools(key, fp, parts, APP_VERSION).catch(() => {});
      const res = await handleToolsCall(ctx, id, body?.params);
      if (acceptsEventStream(request)) {
        if (await shouldAnnounce(seenKey(ctx, rateKey), fp).catch(() => false)) {
          return withListChanged(await res.json(), res.status);
        }
      }
      return res;
    }

    default:
      if (isNotification) return new Response(null, { status: 204 });
      return jsonRpcError(id, -32601, `Unknown method "${method}"`);
  }
}

// Apps reached through their MCP server instead of a REST API (OpenSEO has
// no REST API at all). The person pastes the app's MCP link and a key;
// Zeqqat lists the server's tools, turns them into an OpenAPI document of
// its own (one POST operation per tool, marked with x-zeqqat-mcp) and
// imports that like any spec, so search, describe, kinds, policies and the
// activity log work the same. At run time the executor sends each call as
// an MCP tools/call to the instance (lib/executor.ts, bodyEncoding "mcp").
//
// Pure parts (parsing, conversion, kinds) are tested in
// tests/unit/mcp-proxy.test.ts; the network parts only speak JSON-RPC over
// Streamable HTTP, answering either a JSON body or an event stream.

import type { Kind, KindMap } from "./importer/openapi";

export const MCP_PROTOCOL_VERSION = "2025-06-18";
// Some tools (a site crawl, keyword research) take a while.
const TIMEOUT_MS = 120_000;
const MAX_TOOL_PAGES = 20;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

export class McpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    // The server itself answered with a JSON-RPC error, so it didn't do it.
    readonly answered = false,
  ) {
    super(message);
  }
}

// The MCP session never opened, so the tool call wasn't sent.
export class McpNotSent extends McpError {}

export type McpTool = {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Obj;
  outputSchema?: Obj;
  annotations?: { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
};

export type McpServerInfo = { name?: string; title?: string; version?: string; instructions?: string };

// ---------- JSON-RPC over Streamable HTTP ----------

// The JSON-RPC message with this id, from a JSON body or an SSE stream.
export function parseRpcResponse(text: string, contentType: string, id: number): Obj | null {
  const pick = (v: unknown): Obj | null => {
    for (const m of Array.isArray(v) ? v : [v]) {
      const o = obj(m);
      if (o.id === id && ("result" in o || "error" in o)) return o;
    }
    return null;
  };
  if (/text\/event-stream/i.test(contentType)) {
    // Events are separated by a blank line; an event's data may span lines.
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""))
        .join("\n");
      if (!data) continue;
      try {
        const found = pick(JSON.parse(data));
        if (found) return found;
      } catch {
        // not JSON; skip
      }
    }
    return null;
  }
  try {
    return pick(JSON.parse(text));
  } catch {
    return null;
  }
}

export type McpSession = {
  url: string;
  headers: Headers;
  sessionId: string | null;
  serverInfo: McpServerInfo;
  nextId: number;
};

// Headers some hosted MCP servers need to list their tools one by one.
// PostHog's server otherwise offers a single "exec" tool that runs a
// command line, which hides its tools from Zeqqat's search and kinds
// (https://posthog.com/docs/model-context-protocol). The link's query
// string can't carry this, since Zeqqat keeps the link without it.
export function serverHeaders(url: string): Record<string, string> {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return {};
  }
  if (host === "mcp.posthog.com" || host === "mcp-eu.posthog.com") return { "x-posthog-mcp-mode": "tools" };
  return {};
}

async function post(s: Pick<McpSession, "url" | "headers" | "sessionId">, message: Obj, signal?: AbortSignal) {
  const headers = new Headers(s.headers);
  headers.set("content-type", "application/json");
  headers.set("accept", "application/json, text/event-stream");
  headers.set("mcp-protocol-version", MCP_PROTOCOL_VERSION);
  if (!headers.has("user-agent")) headers.set("user-agent", "Zeqqat");
  if (s.sessionId) headers.set("mcp-session-id", s.sessionId);
  for (const [k, v] of Object.entries(serverHeaders(s.url))) if (!headers.has(k)) headers.set(k, v);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort);
  try {
    // A redirect would carry the key somewhere else, so none is followed.
    const res = await fetch(s.url, { method: "POST", headers, body: JSON.stringify(message), redirect: "manual", signal: controller.signal });
    const text = await res.text();
    return { res, text };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

async function rpc(s: McpSession, method: string, params: Obj, signal?: AbortSignal): Promise<{ result: Obj; status: number; raw: Obj }> {
  const id = s.nextId++;
  const { res, text } = await post(s, { jsonrpc: "2.0", id, method, params }, signal);
  if (res.status === 401 || res.status === 403) {
    throw new McpError(`The MCP server refused the key (HTTP ${res.status}). Check the key.`, res.status);
  }
  if (res.status >= 300 && res.status < 400) {
    throw new McpError(`The MCP server redirected (HTTP ${res.status}). Use the final MCP link.`, res.status);
  }
  const msg = parseRpcResponse(text, res.headers.get("content-type") ?? "", id);
  if (!msg) {
    throw new McpError(
      res.ok ? "The server didn't answer like an MCP server. Check that the link is its MCP link." : `The MCP server answered HTTP ${res.status}: ${text.slice(0, 300)}`,
      res.status,
    );
  }
  if (msg.error) {
    const e = obj(msg.error);
    throw new McpError(`MCP error${typeof e.code === "number" ? ` ${e.code}` : ""}: ${typeof e.message === "string" ? e.message : JSON.stringify(e)}`, res.status, true);
  }
  return { result: obj(msg.result), status: res.status, raw: msg };
}

// initialize, then notifications/initialized. Stateless servers ignore the
// session id; stateful ones need it on every later request.
export async function openMcpSession(url: string, headers: Headers, signal?: AbortSignal): Promise<McpSession> {
  const s: McpSession = { url, headers, sessionId: null, serverInfo: {}, nextId: 1 };
  const id = s.nextId++;
  const { res, text } = await post(
    s,
    {
      jsonrpc: "2.0",
      id,
      method: "initialize",
      params: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "Zeqqat", version: "1" } },
    },
    signal,
  );
  if (res.status === 401 || res.status === 403) {
    throw new McpError(`The MCP server refused the key (HTTP ${res.status}). Check the key.`, res.status);
  }
  const msg = parseRpcResponse(text, res.headers.get("content-type") ?? "", id);
  if (!msg || msg.error) {
    const e = obj(msg?.error);
    throw new McpError(
      msg?.error
        ? `The MCP server didn't start a session: ${typeof e.message === "string" ? e.message : "error"}`
        : res.ok
          ? "The server didn't answer like an MCP server. Check that the link is its MCP link."
          : `The MCP server answered HTTP ${res.status}. Check the link and the key.`,
      res.status,
    );
  }
  s.sessionId = res.headers.get("mcp-session-id");
  const result = obj(msg.result);
  const info = obj(result.serverInfo);
  s.serverInfo = {
    name: typeof info.name === "string" ? info.name : undefined,
    title: typeof info.title === "string" ? info.title : undefined,
    version: typeof info.version === "string" ? info.version : undefined,
    instructions: typeof result.instructions === "string" ? result.instructions : undefined,
  };
  await post(s, { jsonrpc: "2.0", method: "notifications/initialized" }, signal).catch(() => undefined);
  return s;
}

export async function listMcpTools(s: McpSession, signal?: AbortSignal): Promise<McpTool[]> {
  const tools: McpTool[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_TOOL_PAGES; page++) {
    const { result } = await rpc(s, "tools/list", cursor ? { cursor } : {}, signal);
    for (const t of Array.isArray(result.tools) ? result.tools : []) {
      const o = obj(t);
      if (typeof o.name !== "string" || !o.name) continue;
      tools.push({
        name: o.name,
        title: typeof o.title === "string" ? o.title : undefined,
        description: typeof o.description === "string" ? o.description : undefined,
        inputSchema: obj(o.inputSchema),
        outputSchema: o.outputSchema ? obj(o.outputSchema) : undefined,
        annotations: obj(o.annotations) as McpTool["annotations"],
      });
    }
    cursor = typeof result.nextCursor === "string" && result.nextCursor ? result.nextCursor : undefined;
    if (!cursor) break;
  }
  return tools;
}

// What a tools/call result means for the agent: structuredContent when the
// tool returns it, otherwise its text (parsed when it is JSON).
export function toolCallOutput(result: Obj): { ok: boolean; text: string } {
  const isError = result.isError === true;
  if (result.structuredContent !== undefined && !isError) {
    return { ok: true, text: JSON.stringify(result.structuredContent) };
  }
  const parts: string[] = [];
  for (const c of Array.isArray(result.content) ? result.content : []) {
    const o = obj(c);
    if (o.type === "text" && typeof o.text === "string") parts.push(o.text);
    else if (o.type === "resource" && typeof obj(o.resource).text === "string") parts.push(obj(o.resource).text as string);
    else if (o.type === "resource_link" && typeof o.uri === "string") parts.push(`[resource] ${o.uri}`);
    else if (o.type === "image" || o.type === "audio") parts.push(`[${o.type} ${typeof o.mimeType === "string" ? o.mimeType : ""} omitted]`);
  }
  const text = parts.join("\n");
  return { ok: !isError, text: text || (isError ? "The tool reported an error." : "{}") };
}

// One call: its own session, so nothing is kept between calls.
export async function callMcpTool(
  url: string,
  headers: Headers,
  tool: string,
  args: Obj,
  signal?: AbortSignal,
): Promise<{ ok: boolean; status: number; text: string }> {
  let s: McpSession;
  try {
    s = await openMcpSession(url, headers, signal);
  } catch (err) {
    throw new McpNotSent(err instanceof Error ? err.message : String(err), err instanceof McpError ? err.status : undefined);
  }
  const { result, status } = await rpc(s, "tools/call", { name: tool, arguments: args }, signal);
  const out = toolCallOutput(result);
  return { ok: out.ok, status, text: out.text };
}

// ---------- tools -> OpenAPI ----------

export const MCP_EXTENSION = "x-zeqqat-mcp";

// Where the MCP endpoint lives on the instance: the instance keeps the
// origin (its base URL), the tools keep the path.
export function splitMcpUrl(raw: string, defaultPath = "/mcp"): { baseUrl: string; mcpPath: string } {
  const url = new URL(raw.trim());
  url.hash = "";
  url.search = "";
  const path = url.pathname.replace(/\/+$/, "");
  return { baseUrl: url.origin, mcpPath: path && path !== "/" ? path : defaultPath };
}

// OpenAPI path keys must be unique, so each tool gets its own key; the
// extension carries the real path the call goes to.
export function mcpToolsToOpenApi(tools: McpTool[], opts: { title: string; version?: string; mcpPath: string; description?: string }): Obj {
  const paths: Obj = {};
  for (const t of tools) {
    const input = { type: "object", properties: {}, ...t.inputSchema } as Obj;
    const desc = t.description?.trim();
    const summary = t.title?.trim() || t.annotations?.title?.trim() || (desc ? desc.split(/\n|(?<=\.)\s/)[0].slice(0, 200) : undefined);
    const op: Obj = {
      operationId: t.name,
      [MCP_EXTENSION]: { path: opts.mcpPath, tool: t.name, annotations: t.annotations ?? {} },
      requestBody: { required: true, content: { "application/json": { schema: input } } },
      responses: {
        "200": t.outputSchema
          ? { description: "Tool result", content: { "application/json": { schema: t.outputSchema } } }
          : { description: "Tool result" },
      },
    };
    if (summary) op.summary = summary;
    if (desc && desc !== summary) op.description = desc;
    paths[`${opts.mcpPath}/tools/${encodeURIComponent(t.name)}`] = { post: op };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: opts.title,
      version: opts.version ?? "mcp",
      description: opts.description ?? `Tools of the ${opts.title} MCP server at ${opts.mcpPath}, listed by Zeqqat.`,
    },
    servers: [{ url: "/" }],
    components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
    security: [{ bearerAuth: [] }],
    paths,
  };
}

// Kinds from the server's own hints first, then the tool's name. A tool
// that says nothing and doesn't look like a read counts as edit, so the
// default read-only grant never runs it.
export function mcpToolKind(t: McpTool): Kind {
  const a = t.annotations ?? {};
  const n = t.name.toLowerCase();
  if (a.destructiveHint === true && a.readOnlyHint !== true) return "delete";
  if (a.readOnlyHint === true) return "read";
  if (/^(delete|remove|archive|destroy|purge|drop|revoke|uninstall|cancel)[_-]?/.test(n)) return "delete";
  if (/^(create|add|save|new|run|start|generate|submit|send|crawl|enrich|import|upload|register|schedule|track)[_-]?/.test(n)) return "create";
  if (a.readOnlyHint === undefined && /^(get|list|search|find|read|fetch|show|describe|estimate|explore|inspect|whoami|map|scrape|research|export|query|check|view|count)[_-]?/.test(n)) {
    return "read";
  }
  return "edit";
}

export function mcpKinds(tools: McpTool[]): KindMap {
  const out: KindMap = {};
  for (const t of tools) out[t.name] = mcpToolKind(t);
  return out;
}

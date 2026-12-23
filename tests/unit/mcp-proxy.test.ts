import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildRequest } from "../../lib/executor";
import { convertOpenApi } from "../../lib/importer/openapi";
import {
  callMcpTool,
  listMcpTools,
  mcpKinds,
  mcpToolKind,
  mcpToolsToOpenApi,
  openMcpSession,
  parseRpcResponse,
  splitMcpUrl,
  toolCallOutput,
  type McpTool,
} from "../../lib/mcp-proxy";

const TOOLS: McpTool[] = [
  {
    name: "list_projects",
    description: "List your projects. Returns ids and names.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: "create_project",
    title: "Create project",
    inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  { name: "archive_project", inputSchema: { type: "object", properties: { id: { type: "string" } } }, annotations: { destructiveHint: true } },
  { name: "update_project_context", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: false } },
];

describe("MCP responses", () => {
  it("reads a JSON body or an event stream", () => {
    const msg = { jsonrpc: "2.0", id: 2, result: { ok: 1 } };
    expect(parseRpcResponse(JSON.stringify(msg), "application/json", 2)).toEqual(msg);
    const sse = `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/progress" })}\n\nevent: message\ndata: ${JSON.stringify(msg)}\n\n`;
    expect(parseRpcResponse(sse, "text/event-stream", 2)).toEqual(msg);
    expect(parseRpcResponse(JSON.stringify(msg), "application/json", 3)).toBeNull();
  });

  it("turns a tool result into what the agent reads", () => {
    expect(toolCallOutput({ structuredContent: { a: 1 }, content: [{ type: "text", text: "x" }] })).toEqual({ ok: true, text: '{"a":1}' });
    expect(toolCallOutput({ content: [{ type: "text", text: '{"b":2}' }] })).toEqual({ ok: true, text: '{"b":2}' });
    expect(toolCallOutput({ isError: true, content: [{ type: "text", text: "no credits" }] })).toEqual({ ok: false, text: "no credits" });
  });
});

describe("MCP tools as a catalog", () => {
  it("keeps the MCP path on the instance and the tool as the endpoint", () => {
    expect(splitMcpUrl("https://seo.example.com/mcp/")).toEqual({ baseUrl: "https://seo.example.com", mcpPath: "/mcp" });
    expect(splitMcpUrl("https://seo.example.com", "/mcp")).toEqual({ baseUrl: "https://seo.example.com", mcpPath: "/mcp" });
    expect(splitMcpUrl("https://x.example.com/", "/")).toEqual({ baseUrl: "https://x.example.com", mcpPath: "/" });
  });

  it("gives every tool a kind from its hints, then its name", () => {
    expect(mcpKinds(TOOLS)).toEqual({
      list_projects: "read",
      create_project: "create",
      archive_project: "delete",
      update_project_context: "edit",
    });
    expect(mcpToolKind({ name: "get_thing" })).toBe("read");
    expect(mcpToolKind({ name: "get_thing", annotations: { readOnlyHint: false } })).toBe("edit");
  });

  it("imports each tool as an endpoint sent to the MCP path", () => {
    const doc = mcpToolsToOpenApi(TOOLS, { title: "OpenSEO", mcpPath: "/mcp" });
    const { endpoints, warnings } = convertOpenApi(doc, { orgSlug: "gaita", integrationSlug: "openseo", kinds: mcpKinds(TOOLS) });
    expect(warnings).toEqual([]);
    expect(endpoints.map((e) => e.name)).toEqual(TOOLS.map((t) => t.name));
    const create = endpoints.find((e) => e.name === "create_project")!;
    expect(create).toMatchObject({ method: "POST", path: "/mcp", bodyEncoding: "mcp", kind: "create", summary: "Create project" });
    expect(create.credentialScheme).toEqual({ type: "bearer" });
    expect(create.inputSchema).toMatchObject({ required: ["name"] });
    for (const e of endpoints) expect(e.importWarnings).toEqual([]);

    const { url, body } = buildRequest("https://seo.example.com", create, { name: "Blog" });
    expect(url.toString()).toBe("https://seo.example.com/mcp");
    expect(JSON.parse(body!)).toMatchObject({ method: "tools/call", params: { name: "create_project", arguments: { name: "Blog" } } });
  });
});

describe("MCP over Streamable HTTP", () => {
  let server: Server;
  let url: string;
  const seen: { method: string; auth?: string; session?: string }[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const msg = JSON.parse(raw);
        seen.push({ method: msg.method, auth: req.headers.authorization, session: req.headers["mcp-session-id"] as string | undefined });
        if (req.headers.authorization !== "Bearer oseo_test") {
          res.writeHead(401).end();
          return;
        }
        if (msg.method === "notifications/initialized") {
          res.writeHead(202).end();
          return;
        }
        let result: unknown;
        if (msg.method === "initialize") result = { protocolVersion: "2025-06-18", serverInfo: { name: "open-seo", version: "1.2.3" }, capabilities: {} };
        if (msg.method === "tools/list") {
          result = msg.params.cursor ? { tools: TOOLS.slice(2) } : { tools: TOOLS.slice(0, 2), nextCursor: "p2" };
        }
        if (msg.method === "tools/call") {
          result = { content: [{ type: "text", text: JSON.stringify({ called: msg.params.name, args: msg.params.arguments }) }] };
        }
        // The call answers as an event stream, the rest as JSON.
        if (msg.method === "tools/call") {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })}\n\n`);
        } else {
          res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" });
          res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("lists every page of tools with the key", async () => {
    const s = await openMcpSession(url, new Headers({ authorization: "Bearer oseo_test" }));
    expect(s.serverInfo).toMatchObject({ name: "open-seo", version: "1.2.3" });
    const tools = await listMcpTools(s);
    expect(tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
    expect(seen.find((x) => x.method === "tools/list")?.session).toBe("s1");
  });

  it("calls a tool", async () => {
    const r = await callMcpTool(url, new Headers({ authorization: "Bearer oseo_test" }), "create_project", { name: "Blog" });
    expect(r.ok).toBe(true);
    expect(JSON.parse(r.text)).toEqual({ called: "create_project", args: { name: "Blog" } });
  });

  it("says so when the key is refused", async () => {
    await expect(openMcpSession(url, new Headers({ authorization: "Bearer wrong" }))).rejects.toThrow(/refused the key/);
  });
});

describe("preset kinds", () => {
  it("only ever makes a tool count as less than delete, and never one that removes, shares or spends", async () => {
    const { MCP_PRESETS } = await import("../../lib/app-presets");
    const kinds = MCP_PRESETS.find((p) => p.slug === "openseo")!.kinds!;
    expect(kinds).toEqual({ save_keywords: "edit", save_report: "edit", save_report_template: "edit" });
  });
});

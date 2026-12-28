// Treg (@zeqqat/treg) is bundled and reached through its own MCP server. Its
// one call is offered as three tools, so that endpoints that change or delete
// need edits or deletes turned on. Runs against a stand-in.
//
//   pnpm exec tsx tests/e2e/treg-flow.ts

import { chmodSync, mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54348;
const STANDIN_PORT = 4585;

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok - ${msg}`);
}

type Call = { name: string; arguments: Record<string, unknown> };
const calls: Call[] = [];

function standIn(): Promise<Server> {
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const json = (status: number, v: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(v));
    };
    if (req.url !== "/mcp/" || req.method !== "POST") return json(404, {});
    // Treg answers any key here, and says it is wrong only inside a tool's answer.
    const good = req.headers.authorization === "Bearer good";
    const msg = JSON.parse(raw);
    const ok = (result: unknown) => json(200, { jsonrpc: "2.0", id: msg.id, result });
    if (msg.method === "initialize") return ok({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "treg", version: "1" } });
    if (msg.method === "tools/list") return ok({ tools: [{ name: "call", inputSchema: { type: "object" } }] });
    if (msg.method !== "tools/call") return res.writeHead(202).end();
    const call = msg.params as Call;
    calls.push(call);
    const answer = (data: object) => ok({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: { hint: null, error: null, ...data } });
    if (!good) return answer({ error: "this treg key no longer works" });
    if (call.name === "balance") return answer({ team: "acme", balance_usd: 1 });
    if (call.name === "catalog_get") return answer({ endpoint: { input: { queryParams: { token: { type: "string" } } } } });
    if (call.name === "call") {
      const id = call.arguments.endpoint_id;
      if (id === "poor.search") return answer({ status: 402, call_id: "c1", body: { detail: "insufficient balance" } });
      if (id === "down.search") return answer({ status: 502, call_id: "c1", body: "bad gateway" });
      return answer({ status: 200, call_id: "c1", cost_usd: 0.001, body: { text: "x".repeat(id === "long.search" ? 9000 : 5) } });
    }
    return json(200, { jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: `Unknown tool: ${call.name}` } });
  });
  return new Promise((done) => server.listen(STANDIN_PORT, () => done(server)));
}

async function main() {
  const server = await standIn();
  const url = `http://localhost:${STANDIN_PORT}`;

  const parent = mkdtempSync(join(tmpdir(), "zeqqat-treg-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("treg");

  let closePool = async () => {};
  try {
    Object.assign(process.env, {
      DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/treg`,
      ZEQQAT_PUBLIC_URL: "http://localhost:3000",
      ZEQQAT_EDITION: "self-hosted",
      ZEQQAT_TELEMETRY: "0",
    });
    process.env.ZEQQAT_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { and, eq } = await import("drizzle-orm");
    const schema = await import("../../db/schema");
    const { db } = await import("../../db");
    closePool = async () => {
      await (db as unknown as { $client: { end(): Promise<void> } }).$client.end().catch(() => {});
    };
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
    const { newId } = await import("../../lib/id");
    const { syncOfficialCatalog } = await import("../../lib/official-catalog");
    const { checkMcpTarget, saveMcpApp } = await import("../../lib/mcp-app-save");
    const { runEndpoint } = await import("../../lib/executor");
    const { newShortId } = await import("../../lib/connections");
    await syncOfficialCatalog();

    const userId = newId();
    await db.insert(schema.user).values({ id: userId, name: "Test", email: "test@example.com", emailVerified: true, username: "test" } as typeof schema.user.$inferInsert);
    const orgId = newId();
    await db.insert(schema.organization).values({ id: orgId, slug: "test", displayName: "Test", kind: "personal", ownerUserId: userId } as typeof schema.organization.$inferInsert);
    const wsId = newId();
    await db.insert(schema.workspace).values({ id: wsId, organizationId: orgId, slug: "main", name: "main" });

    const app = (await db.query.integration.findFirst({ where: and(eq(schema.integration.slug, "treg"), eq(schema.integration.official, true)) }))!;
    assert(app?.mcpPath === "/mcp/", "@zeqqat/treg is in the catalog, reached at /mcp/");
    const connect = async (alias: string, address: string, key: string) => {
      const target = await checkMcpTarget({ catalogOrgIds: [orgId], alias, mcpUrlRaw: address, integrationId: app.id, presetSlug: "" });
      if ("error" in target) return target;
      return saveMcpApp({
        userId,
        acct: { organizationId: orgId, organizationSlug: "test" },
        toWorkspace: null,
        target,
        nameRaw: "",
        authorization: `Bearer ${key}`,
        secret: key,
        hint: { start: "", end: "" },
      });
    };
    const bad = await connect("bad", `${url}/mcp/`, "nope");
    assert("error" in bad && /Treg refused the key: this treg key no longer works/.test(bad.error), "a wrong key is refused, though its tools are listed");
    assert("ok" in (await connect("production", `${url}/mcp`, "good")), "a key connects it, with or without the last slash");

    const instances = await db.select().from(schema.instance).where(eq(schema.instance.organizationId, orgId));
    const connId = newId();
    await db.insert(schema.connection).values({ id: connId, organizationId: orgId, workspaceId: wsId, name: "main", shortId: newShortId(), createdByUserId: userId } as typeof schema.connection.$inferInsert);
    for (const i of instances) {
      await db.insert(schema.workspaceInstance).values({ workspaceId: wsId, instanceId: i.id } as typeof schema.workspaceInstance.$inferInsert);
      await db.insert(schema.connectionGrant).values({ id: newId(), connectionId: connId, instanceId: i.id, allowRead: true, allowCreate: true, allowEdit: true, allowDelete: false } as typeof schema.connectionGrant.$inferInsert);
    }
    const ctx = {
      organizationId: orgId,
      organizationSlug: "test",
      organizationKind: "personal",
      workspaceId: wsId,
      oauthClientId: null,
      userId,
      connectionId: connId,
      callerRole: "admin",
      reason: "test",
    } as unknown as Parameters<typeof runEndpoint>[0];
    const run = (endpointName: string, inputs: Record<string, unknown>) => runEndpoint(ctx, { endpointName, instanceAlias: "production", inputs });

    const last = async () => (await db.query.callLog.findFirst({ orderBy: (c, { desc }) => desc(c.createdAt) }))!;
    const search = await run("call", { endpoint_id: "tavily.search", params: { query: "zeqqat" } });
    assert(search.ok && calls.at(-1)?.name === "call", "a search runs");
    assert(JSON.stringify(calls.at(-1)?.arguments) === '{"endpoint_id":"tavily.search","params":{"query":"zeqqat"}}', "with its inputs as given");
    assert(!search.text.includes("null"), "fields Treg left empty are dropped");
    const get = await run("catalog_get", { endpoint_id: "tavily.search" });
    assert(get.ok && get.text.includes('"token":{"type":"string"}'), "an endpoint's inputs are shown whole");
    const long = await run("call", { endpoint_id: "long.search" });
    assert(long.ok && /call_id c1, offset 0/.test(long.text), "a long result says how to read the rest");

    const poor = await run("call", { endpoint_id: "poor.search" });
    assert(!poor.ok && /HTTP 402/.test(poor.text) && /balance is too low/.test(poor.text), "a call Treg refused is a failed call, and says why");
    assert(!poor.ok && poor.sent === "refused", "and a loop may run it again");
    const row = await last();
    assert(row.outcome === "error" && row.httpStatus === 402, "it is logged as failed");
    const down = await run("call", { endpoint_id: "down.search" });
    assert(!down.ok && down.sent === "maybe", "one that broke on the way may have gone through");

    let before = calls.length;
    for (const [id, tool] of [["slack.slack.message.send", "call_edit"], ["x.delete-posts", "call_delete"]]) {
      const held = await run("call", { endpoint_id: id });
      assert(!held.ok && held.text.includes(tool) && calls.length === before, `call doesn't run ${id}, it names ${tool}`);
    }
    const edit = await run("call_edit", { endpoint_id: "slack.slack.message.send", body: { text: "hi" } });
    assert(edit.ok && calls.at(-1)?.name === "call", "call_edit goes out as call");
    before = calls.length;
    const off = await run("call_delete", { endpoint_id: "x.delete-posts" });
    assert(!off.ok && calls.length === before, "with deletes off, nothing reaches Treg");
    await db.update(schema.connectionGrant).set({ allowDelete: true, allowEdit: false }).where(eq(schema.connectionGrant.connectionId, connId));
    const on = await run("call_delete", { endpoint_id: "x.delete-posts" });
    assert(on.ok && calls.at(-1)?.name === "call", "with deletes on it goes out as call");
    before = calls.length;
    const noEdit = await run("call_edit", { endpoint_id: "slack.slack.message.send" });
    assert(!noEdit.ok && calls.length === before, "with edits off, no message is sent");
  } finally {
    await closePool();
    await pg.stop();
    server.close();
  }
  console.log("treg flow passed");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);

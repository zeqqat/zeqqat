// Monid (@zeqqat/monid) is bundled and reached through its own MCP server.
// Its one monid_run is offered as two tools, so that the endpoints that
// delete need delete turned on. Runs against a stand-in.
//
//   pnpm exec tsx tests/e2e/monid-flow.ts

import { chmodSync, mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54347;
const STANDIN_PORT = 4583;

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
    if (req.url !== "/v1" || req.method !== "POST") return json(404, {});
    if (req.headers.authorization !== "Bearer good") return json(401, {});
    const msg = JSON.parse(raw);
    const ok = (result: unknown) => json(200, { jsonrpc: "2.0", id: msg.id, result });
    if (msg.method === "initialize") return ok({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "monid", version: "1" } });
    if (msg.method === "tools/list") return ok({ tools: [{ name: "monid_run", inputSchema: { type: "object" } }] });
    if (msg.method !== "tools/call") return res.writeHead(202).end();
    const call = msg.params as Call;
    calls.push(call);
    const answer = (data: unknown) => ok({ content: [{ type: "text", text: JSON.stringify(data) }] });
    if (call.name === "monid_inspect") return answer({ price: { selectors: [{ label: "Model", key: "model_id" }] }, input: { body: { properties: { token: { type: "string" } } } } });
    if (call.name === "monid_run") return answer({ runId: "01RUN", status: "COMPLETED", output: { text: "x".repeat(call.arguments.endpoint === "/long" ? 9000 : 5) } });
    return json(200, { jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: `Unknown tool: ${call.name}` } });
  });
  return new Promise((done) => server.listen(STANDIN_PORT, () => done(server)));
}

async function main() {
  const server = await standIn();
  const url = `http://localhost:${STANDIN_PORT}`;

  const parent = mkdtempSync(join(tmpdir(), "zeqqat-monid-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("monid");

  let closePool = async () => {};
  try {
    Object.assign(process.env, {
      DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/monid`,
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

    const app = (await db.query.integration.findFirst({ where: and(eq(schema.integration.slug, "monid"), eq(schema.integration.official, true)) }))!;
    assert(app?.mcpPath === "/v1", "@zeqqat/monid is in the catalog, reached at /v1");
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
    const bad = await connect("bad", `${url}/v1`, "nope");
    assert("error" in bad && /refused the key/.test(bad.error), "a wrong key is refused and nothing is saved");
    assert("ok" in (await connect("production", `${url}/v1`, "good")), "a key connects it, from the filled in link");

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

    const search = await run("monid_run", { provider: "x", endpoint: "/twitter/search-posts", input: { body: { query: "zeqqat" } } });
    assert(search.ok && calls.at(-1)?.name === "monid_run", "a search runs");
    assert(JSON.stringify(calls.at(-1)?.arguments.input) === '{"body":{"query":"zeqqat"}}', "with its input as given");
    const inspect = await run("monid_inspect", { provider: "x", endpoint: "/tts" });
    assert(inspect.ok && inspect.text.includes('"key":"model_id"') && inspect.text.includes('"token":{"type":"string"}'), "an endpoint's inputs are shown whole");
    const long = await run("monid_run", { provider: "x", endpoint: "/long" });
    assert(long.ok && /runId 01RUN, outputOffset 0/.test(long.text), "a long result says how to read the rest");

    const before = calls.length;
    const sneaky = await run("monid_run", { provider: "agentmail", endpoint: "/release-inboxes/{id}" });
    assert(!sneaky.ok && /monid_run_delete/.test(sneaky.text), "monid_run doesn't delete");
    const off = await run("monid_run_delete", { provider: "agentmail", endpoint: "/release-inboxes/{id}" });
    assert(!off.ok && calls.length === before, "and with deletes off, nothing reaches Monid");
    await db.update(schema.connectionGrant).set({ allowDelete: true }).where(eq(schema.connectionGrant.connectionId, connId));
    const on = await run("monid_run_delete", { provider: "agentmail", endpoint: "/release-inboxes/{id}" });
    assert(on.ok && calls.at(-1)?.name === "monid_run", "with deletes on it goes out as monid_run");
  } finally {
    await closePool();
    await pg.stop();
    server.close();
  }
  console.log("monid flow passed");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);

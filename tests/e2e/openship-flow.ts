// Openship (@zeqqat/openship) is bundled, but reached through its own MCP
// server: connecting one saves only the address and the key, never what
// that key happens to list, and calls go out as tools/call. Runs against a
// stand-in; with OPENSHIP_URL and OPENSHIP_TOKEN (full access) set, against
// that Openship, where it makes a project and deletes it again.
//
//   pnpm exec tsx tests/e2e/openship-flow.ts

import { chmodSync, mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54341;
const STANDIN_PORT = 4573;

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok - ${msg}`);
}

// Answers like Openship 2.1.2: refusals are tool errors with a code, and
// tools/list shows only what the token may use.
function standIn(): Promise<Server> {
  const projects = new Map<string, { id: string; name: string; env: { key: string; value: string }[] }>();
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const json = (status: number, v: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(v));
    };
    const token = String(req.headers.authorization ?? "").replace("Bearer ", "");
    if (req.url !== "/api/mcp" || req.method !== "POST") return json(404, {});
    if (!["opsh_pat_full", "opsh_pat_ro"].includes(token)) return json(401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Missing or invalid access token" } });
    const msg = JSON.parse(raw);
    const ok = (result: unknown) => json(200, { jsonrpc: "2.0", id: msg.id, result });
    const answer = (data: unknown, isError = false) => ok({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], isError });
    if (msg.method === "initialize") return ok({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "openship", version: "1.0.0" } });
    if (msg.method === "tools/list") {
      const names = token === "opsh_pat_ro" ? ["get_projects_home"] : ["get_projects_home", "post_projects"];
      return ok({ tools: names.map((name) => ({ name, inputSchema: { type: "object" }, annotations: { readOnlyHint: name.startsWith("get_") } })) });
    }
    if (msg.method !== "tools/call") return res.writeHead(202).end();
    const { name, arguments: a } = msg.params as { name: string; arguments: { id?: string; body?: Record<string, unknown> } };
    if (!name.startsWith("get_") && token === "opsh_pat_ro") return answer({ error: "This access token is read-only", code: "TOKEN_READ_ONLY" }, true);
    const p = a.id ? projects.get(a.id) : undefined;
    if (a.id && !p) return answer({ error: `project '${a.id}' not found`, code: "NOT_FOUND" }, true);
    if (name === "post_projects") {
      if (!a.body?.name) return answer({ error: "Invalid tool arguments.", code: "INVALID_TOOL_ARGUMENTS" }, true);
      const made = { id: `proj_${projects.size + 1}`, name: String(a.body.name), env: [] };
      projects.set(made.id, made);
      return answer({ data: made });
    }
    if (name === "patch_projects_by_id_env") {
      p!.env = a.body!.upserts as { key: string; value: string }[];
      return answer({ data: { saved: p!.env.length } });
    }
    if (name === "get_projects_by_id_env") return answer({ data: p!.env });
    if (name === "delete_projects_by_id") return answer({ data: { deleted: projects.delete(p!.id) } });
    if (name === "get_projects_by_id") return answer({ data: p });
    return json(200, { jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: `Unknown tool: ${name}` } });
  });
  return new Promise((done) => server.listen(STANDIN_PORT, () => done(server)));
}

async function main() {
  const real = process.env.OPENSHIP_URL?.replace(/\/+$/, "");
  const server = real ? null : await standIn();
  const url = real ?? `http://localhost:${STANDIN_PORT}`;
  const full = real ? process.env.OPENSHIP_TOKEN! : "opsh_pat_full";
  const readOnly = real ? process.env.OPENSHIP_READ_TOKEN : "opsh_pat_ro";

  const parent = mkdtempSync(join(tmpdir(), "zeqqat-openship-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("ship");

  let closePool = async () => {};
  try {
    Object.assign(process.env, {
      DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/ship`,
      ZEQQAT_PUBLIC_URL: "http://localhost:3000",
      ZEQQAT_EDITION: "self-hosted",
      ZEQQAT_TELEMETRY: "0",
    });
    process.env.ZEQQAT_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { and, eq, isNull } = await import("drizzle-orm");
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

    const app = (await db.query.integration.findFirst({ where: and(eq(schema.integration.slug, "openship"), eq(schema.integration.official, true)) }))!;
    assert(app?.mcpPath === "/api/mcp", "@zeqqat/openship is in the catalog, reached at /api/mcp");
    const tools = () => db.select({ name: schema.apiEndpoint.name }).from(schema.apiEndpoint).where(and(eq(schema.apiEndpoint.integrationId, app.id), isNull(schema.apiEndpoint.removedAt)));
    const before = (await tools()).length;
    assert(before > 600, `with every tool (${before})`);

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
    const bad = await connect("bad", url, "opsh_pat_nope");
    assert("error" in bad && /refused the key/.test(bad.error), "a wrong token is refused and nothing is saved");
    const ok = await connect("production", url, full);
    assert("ok" in ok, `a token connects it${"error" in ok ? `: ${ok.error}` : ""}`);
    // The MCP link itself, or a page of the dashboard, works as the address.
    if (readOnly) assert("ok" in (await connect("reader", `${url}/api/mcp`, readOnly)), "so does a read-only token, with the MCP link pasted");
    const again = await connect("production", `${url}/settings`, full);
    assert("error" in again && /"production" already uses this key/.test(again.error), "one token can't be connected twice, however its address is typed");
    assert((await tools()).length === before, "what a token may see never changes the shared tools");

    const instances = await db.select().from(schema.instance).where(eq(schema.instance.organizationId, orgId));
    assert(instances.every((i) => i.baseUrl === new URL(url).origin), "only the address is kept");

    const connId = newId();
    await db.insert(schema.connection).values({ id: connId, organizationId: orgId, workspaceId: wsId, name: "main", shortId: newShortId(), createdByUserId: userId } as typeof schema.connection.$inferInsert);
    for (const i of instances) {
      await db.insert(schema.workspaceInstance).values({ workspaceId: wsId, instanceId: i.id } as typeof schema.workspaceInstance.$inferInsert);
      await db.insert(schema.connectionGrant).values({ id: newId(), connectionId: connId, instanceId: i.id, allowRead: true, allowCreate: true, allowEdit: true, allowDelete: true } as typeof schema.connectionGrant.$inferInsert);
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
    const run = async (endpointName: string, inputs: Record<string, unknown>, instanceAlias = "production") => {
      const r = await runEndpoint(ctx, { endpointName, instanceAlias, inputs });
      if (process.env.SHOW) console.log(`--- ${endpointName} ${JSON.stringify(inputs).slice(0, 200)}\n${r.text.slice(0, Number(process.env.SHOW))}`);
      return r;
    };
    const dataOf = (r: Awaited<ReturnType<typeof run>>) => (r.ok ? (((r.data as { data?: unknown }).data ?? r.data) as Record<string, unknown>) : {});

    const made = await run("post_projects", { body: { name: `zeqqat-e2e-${Date.now().toString(36)}` } });
    const id = String(dataOf(made).id ?? (dataOf(made).project as { id?: string })?.id);
    assert(made.ok && id.length > 5 && id !== "undefined", "creates a project");
    const set = await run("patch_projects_by_id_env", {
      id,
      body: { environment: "production", upserts: [{ key: "NODE_ENV", value: "production" }, { key: "API_TOKEN", value: "hunter2hunter2", isSecret: false }], deletes: [] },
    });
    assert(set.ok, "sets its variables, with id beside body");
    const env = await run("get_projects_by_id_env", { id, query: { environment: "production" } });
    assert(env.ok && env.text.includes("NODE_ENV") && env.text.includes("API_TOKEN"), "reads the variables' names");
    assert(!env.text.includes("hunter2"), "and never shows a secret one's value");

    const nope = await run("get_projects_by_id", { id: "proj_nope" });
    assert(!nope.ok && /didn't find it/.test(nope.text), "says what Openship's NOT_FOUND means");
    const wrong = await run("post_projects", { body: { nme: "x" } });
    assert(!wrong.ok && /inside body/.test(wrong.text), "says how inputs are laid out when they don't fit");
    if (readOnly) {
      const ro = await run("post_projects", { body: { name: "x" } }, "reader");
      assert(!ro.ok && /read only/.test(ro.text), "says a read-only connection can't change anything");
    }
    const gone = await run("delete_projects_by_id", { id });
    assert(gone.ok, `deletes the project${gone.ok ? "" : `: ${gone.text}`}`);
    const after = await run("get_projects_by_id", { id });
    assert(!after.ok, "and it's gone");
  } finally {
    await closePool();
    await pg.stop();
    server?.close();
  }
  console.log("openship flow passed");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);

// An app that comes in through its MCP link saves its tools in Postgres:
// every endpoint is stored with body_encoding 'mcp', which the database must
// accept (v0.11.9 shipped without that and OpenSEO failed to save).
// Instance names are unique within one app, not across apps (v0.11.11).
//
//   pnpm exec tsx tests/e2e/mcp-import-flow.ts

import { chmodSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54334;

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok - ${msg}`);
}

async function main() {
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-mcp-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("mcp");

  let closePool = async () => {};
  try {
    Object.assign(process.env, {
      DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/mcp`,
      ZEQQAT_PUBLIC_URL: "http://localhost:3000",
    });
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { eq } = await import("drizzle-orm");
    const schema = await import("../../db/schema");
    const { db } = await import("../../db");
    const { importSpec } = await import("../../lib/catalog-import");
    const { mcpKinds, mcpToolsToOpenApi } = await import("../../lib/mcp-proxy");
    const { newId } = await import("../../lib/id");
    const { encryptCredential } = await import("../../lib/crypto");
    process.env.ZEQQAT_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
    closePool = async () => {
      await (db as unknown as { $client: { end(): Promise<void> } }).$client.end().catch(() => {});
    };

    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });

    const userId = newId();
    await db.insert(schema.user).values({ id: userId, name: "Test", email: "test@example.com", emailVerified: true, username: "test" } as typeof schema.user.$inferInsert);
    const orgId = newId();
    await db.insert(schema.organization).values({ id: orgId, slug: "test", displayName: "Test", kind: "personal", ownerUserId: userId } as typeof schema.organization.$inferInsert);

    const tools = [
      { name: "whoami", description: "Show the account.", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } },
      { name: "create_project", description: "Create a project.", inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
      { name: "delete_report", description: "Delete a report.", inputSchema: { type: "object", properties: { id: { type: "string" } } }, annotations: { destructiveHint: true } },
    ];
    const doc = mcpToolsToOpenApi(tools, { title: "OpenSEO", version: "1.0.0", mcpPath: "/mcp" });
    const summary = await db.transaction((tx) =>
      importSpec(tx, {
        organizationId: orgId,
        orgSlug: "test",
        integrationSlug: "openseo",
        integrationName: "OpenSEO",
        official: false,
        rawSpec: JSON.stringify(doc),
        sourceUrl: "https://seo.example.com/mcp",
        release: "1.0.0",
        kinds: mcpKinds(tools),
        nameFrom: "operationId",
      }),
    );
    assert(summary, "import finished");

    const integ = await db.query.integration.findFirst({ where: eq(schema.integration.slug, "openseo") });
    const rows = await db.select().from(schema.apiEndpoint).where(eq(schema.apiEndpoint.integrationId, integ!.id));
    assert(rows.length === 3, `3 tools saved (got ${rows.length})`);
    assert(rows.every((r) => r.bodyEncoding === "mcp"), "every tool is saved as an MCP call");
    const kinds = Object.fromEntries(rows.map((r) => [r.name, r.kind]));
    assert(kinds.whoami === "read" && kinds.create_project === "create" && kinds.delete_report === "delete", "kinds come from the MCP hints and names");

    // Two apps may each have an instance called "production"; one app may not have two.
    const other = await db.transaction((tx) =>
      importSpec(tx, {
        organizationId: orgId,
        orgSlug: "test",
        integrationSlug: "other",
        integrationName: "Other",
        official: false,
        rawSpec: JSON.stringify(mcpToolsToOpenApi(tools, { title: "Other", version: "1.0.0", mcpPath: "/mcp" })),
        sourceUrl: "https://other.example.com/mcp",
        release: "1.0.0",
        kinds: mcpKinds(tools),
        nameFrom: "operationId",
      }),
    );
    const addInstance = (integrationId: string) =>
      db.insert(schema.instance).values({
        id: newId(),
        organizationId: orgId,
        integrationId,
        alias: "production",
        baseUrl: "https://example.com",
        credential: encryptCredential("k"),
        createdByUserId: userId,
      });
    await addInstance(integ!.id);
    await addInstance(other.integrationId);
    assert(true, "two apps can each have an instance called production");
    let refused = false;
    try {
      await addInstance(integ!.id);
    } catch (err) {
      const e = err as { code?: string; cause?: { code?: string } };
      refused = (e.code ?? e.cause?.code) === "23505";
    }
    assert(refused, "one app can't have two instances called production");
  } finally {
    await closePool();
    await pg.stop();
  }
  console.log("mcp import flow passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

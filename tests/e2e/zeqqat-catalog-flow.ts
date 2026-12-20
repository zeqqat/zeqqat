// On zeqqat.com, apps the operator (owner of @zeqqat) adds belong to the
// Zeqqat org, not their personal account (lib/catalog-owner.ts):
// - an OpenSEO they added under their own name earlier moves to
//   @zeqqat/openseo on start, keeping its id, tools and instance;
// - a private tool of theirs that isn't one of Zeqqat's apps stays put;
// - new apps default to @zeqqat for them, never for anyone else, and
//   never on a self-hosted install.
//
//   pnpm exec tsx tests/e2e/zeqqat-catalog-flow.ts

import { chmodSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54336;

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok - ${msg}`);
}

async function main() {
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-catalog-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("cat");

  let closePool = async () => {};
  try {
    Object.assign(process.env, {
      DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/cat`,
      ZEQQAT_PUBLIC_URL: "http://localhost:3000",
      ZEQQAT_EDITION: "cloud",
    });
    process.env.ZEQQAT_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { eq } = await import("drizzle-orm");
    const schema = await import("../../db/schema");
    const { db } = await import("../../db");
    const { importSpec } = await import("../../lib/catalog-import");
    const { mcpKinds, mcpToolsToOpenApi } = await import("../../lib/mcp-proxy");
    const { newId } = await import("../../lib/id");
    const { encryptCredential } = await import("../../lib/crypto");
    const { adoptOperatorPresetApps, catalogFor, catalogOrgIds, zeqqatCatalogFor } = await import("../../lib/catalog-owner");
    closePool = async () => {
      await (db as unknown as { $client: { end(): Promise<void> } }).$client.end().catch(() => {});
    };
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });

    const addUser = async (username: string) => {
      const id = newId();
      await db.insert(schema.user).values({ id, name: username, email: `${username}@example.com`, emailVerified: true, username } as typeof schema.user.$inferInsert);
      const orgId = newId();
      await db.insert(schema.organization).values({ id: orgId, slug: username, displayName: username, kind: "personal", ownerUserId: id } as typeof schema.organization.$inferInsert);
      return { id, orgId };
    };
    const gaita = await addUser("gaita");
    const other = await addUser("someone");
    const zqId = newId();
    await db.insert(schema.organization).values({ id: zqId, slug: "zeqqat", displayName: "Zeqqat", kind: "organization", ownerUserId: gaita.id } as typeof schema.organization.$inferInsert);

    const tools = [
      { name: "whoami", description: "Show the account.", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } },
      { name: "delete_report", description: "Delete a report.", inputSchema: { type: "object" }, annotations: { destructiveHint: true } },
    ];
    const importMcp = (orgId: string, orgSlug: string, slug: string, name: string) =>
      db.transaction((tx) =>
        importSpec(tx, {
          organizationId: orgId,
          orgSlug,
          integrationSlug: slug,
          integrationName: name,
          official: false,
          rawSpec: JSON.stringify(mcpToolsToOpenApi(tools, { title: name, version: "1.0.0", mcpPath: "/mcp" })),
          sourceUrl: "https://seo.example.com/mcp",
          release: "1.0.0",
          kinds: mcpKinds(tools),
          nameFrom: "operationId",
        }),
      );
    const seo = await importMcp(gaita.orgId, "gaita", "openseo", "OpenSEO");
    const op = await importMcp(gaita.orgId, "gaita", "zeqqat_operator", "Zeqqat Operator");
    const theirSeo = await importMcp(other.orgId, "someone", "openseo", "OpenSEO");
    for (const id of [seo.integrationId, op.integrationId, theirSeo.integrationId]) {
      await db.update(schema.integration).set({ mcpPath: "/mcp" }).where(eq(schema.integration.id, id));
    }
    const instId = newId();
    await db.insert(schema.instance).values({
      id: instId,
      organizationId: gaita.orgId,
      integrationId: seo.integrationId,
      alias: "production",
      baseUrl: "https://seo.example.com",
      credential: encryptCredential("oseo_x"),
      createdByUserId: gaita.id,
    });

    const moved = await adoptOperatorPresetApps();
    assert(moved.join() === "openseo", `only openseo moved (got ${moved.join() || "nothing"})`);
    const after = await db.query.integration.findFirst({ where: eq(schema.integration.id, seo.integrationId) });
    assert(after?.organizationId === zqId, "OpenSEO is now @zeqqat/openseo, same id");
    const eps = await db.select().from(schema.apiEndpoint).where(eq(schema.apiEndpoint.integrationId, seo.integrationId));
    assert(eps.length === 2 && eps.every((e) => e.organizationId === zqId), "its tools moved with it");
    const snaps = await db.select().from(schema.integrationApiSpecSnapshot).where(eq(schema.integrationApiSpecSnapshot.integrationId, seo.integrationId));
    assert(snaps.length > 0 && snaps.every((s) => s.organizationId === zqId), "its imports moved with it");
    const inst = await db.query.instance.findFirst({ where: eq(schema.instance.id, instId) });
    assert(inst?.organizationId === gaita.orgId && inst.integrationId === seo.integrationId, "the instance and its key stay with @gaita");
    const opAfter = await db.query.integration.findFirst({ where: eq(schema.integration.id, op.integrationId) });
    assert(opAfter?.organizationId === gaita.orgId, "Zeqqat Operator stays under @gaita");
    const theirs = await db.query.integration.findFirst({ where: eq(schema.integration.id, theirSeo.integrationId) });
    assert(theirs?.organizationId === other.orgId, "someone else's OpenSEO is untouched");
    assert((await adoptOperatorPresetApps()).length === 0, "running again changes nothing");

    const g = { organizationId: gaita.orgId, organizationSlug: "gaita" };
    assert((await catalogFor(gaita.id, g, null)).organizationSlug === "zeqqat", "the operator's new apps default to @zeqqat");
    assert((await catalogFor(gaita.id, g, "account")).organizationSlug === "gaita", "the operator can keep one under their own name");
    assert((await catalogOrgIds(gaita.id, gaita.orgId)).includes(zqId), "the operator can connect @zeqqat's apps");
    const s = { organizationId: other.orgId, organizationSlug: "someone" };
    assert((await catalogFor(other.id, s, "zeqqat")).organizationSlug === "someone", "nobody else can add to @zeqqat");
    assert(!(await catalogOrgIds(other.id, other.orgId)).includes(zqId), "nobody else connects @zeqqat's own-copy apps");
    process.env.ZEQQAT_EDITION = "self-hosted";
    assert((await zeqqatCatalogFor(gaita.id, gaita.orgId)) === null, "a self-hosted install never does this");
  } finally {
    await closePool();
    await pg.stop();
  }
  console.log("zeqqat catalog flow passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

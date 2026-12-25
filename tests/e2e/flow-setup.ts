// What a flow test of one catalog app needs around it: a real Postgres with
// Zeqqat's tables, the bundled catalog, and one person with one instance of
// that app, on the default policy anyone who just connected it has (read,
// create and edit on, delete off).
//
// FLOW_POSTGRES names a running Postgres to make the database in
// (tests/e2e/*.spec.ts do); without it a throwaway one is started.

import { chmodSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";

export function assert(cond: unknown, msg: string, extra?: unknown): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}${extra === undefined ? "" : `\n${JSON.stringify(extra, null, 2)}`}`);
  console.log(`ok - ${msg}`);
}

async function database(port: number): Promise<{ url: string; stop: () => Promise<void> }> {
  const name = `flow_${port}_${Date.now()}`;
  const given = process.env.FLOW_POSTGRES;
  if (given) {
    const admin = new Client({ connectionString: given });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const url = new URL(given);
    url.pathname = `/${name}`;
    return {
      url: url.toString(),
      stop: async () => {
        // Not forced: cutting a connection that is still closing would crash
        // the script. One left behind goes with the tests' Postgres.
        await admin.query(`drop database if exists ${name}`).catch(() => {});
        await admin.end();
      },
    };
  }
  // Postgres's own user must reach the folder when this runs as root.
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-flow-pg-"));
  chmodSync(parent, 0o777);
  const said: unknown[] = [];
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port, user: "postgres", password: "postgres", persistent: false, onLog: (m) => said.push(m), onError: (m) => said.push(m) });
  try {
    await pg.initialise();
    await pg.start();
  } catch (err) {
    throw new Error(`Postgres didn't start: ${String(err)}\n${said.join("\n")}`);
  }
  await pg.createDatabase(name);
  return { url: `postgresql://postgres:postgres@localhost:${port}/${name}`, stop: () => pg.stop() };
}

export async function openFlow(p: { port: number; slug: string; url: string; key: string; alias: string }) {
  const pg = await database(p.port);
  let closePool = async () => {};
  const close = async () => {
    await closePool();
    await pg.stop();
  };
  try {
    Object.assign(process.env, {
      DATABASE_URL: pg.url,
      ZEQQAT_PUBLIC_URL: "http://localhost:3000",
      ZEQQAT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      ZEQQAT_EDITION: "self-hosted",
      ZEQQAT_TELEMETRY: "0",
      ZEQQAT_TEST_INSTALL: "1",
    });
    // Imported only now: these read the env above when they load.
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { and, eq } = await import("drizzle-orm");
    const s = await import("../../db/schema");
    const { db } = await import("../../db");
    closePool = async () => {
      await (db as unknown as { $client: { end(): Promise<void> } }).$client.end().catch(() => {});
    };
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
    const { newId } = await import("../../lib/id");
    const { syncOfficialCatalog } = await import("../../lib/official-catalog");
    const { encryptCredential } = await import("../../lib/crypto");
    const { runEndpoint } = await import("../../lib/executor");
    const { giveInstance } = await import("../../lib/instance-ops");
    const { primaryConnection } = await import("../../lib/connections");
    const { toolSearch, toolDescribe } = await import("../../lib/mcp-tools");
    await syncOfficialCatalog();

    const userId = newId();
    await db.insert(s.user).values({ id: userId, name: "Ann", email: "ann@example.com", emailVerified: true } as typeof s.user.$inferInsert);
    const orgId = newId();
    await db.insert(s.organization).values({ id: orgId, slug: "ann", displayName: "Ann", kind: "personal", ownerUserId: userId } as typeof s.organization.$inferInsert);
    await db.insert(s.membership).values({ id: newId(), organizationId: orgId, userId, role: "owner" } as typeof s.membership.$inferInsert);
    const wsId = newId();
    await db.insert(s.workspace).values({ id: wsId, organizationId: orgId, slug: "main", name: "main" });
    const app = await db.query.integration.findFirst({ where: and(eq(s.integration.slug, p.slug), eq(s.integration.official, true)) });
    assert(app, `@zeqqat/${p.slug} is in the catalog`);

    const instId = newId();
    await db.insert(s.instance).values({ id: instId, organizationId: orgId, integrationId: app.id, alias: p.alias, baseUrl: p.url, credential: encryptCredential(p.key), lastStatus: "ok", createdByUserId: userId });
    await giveInstance(db, wsId, instId);
    await primaryConnection({ workspaceId: wsId, organizationId: orgId, organizationSlug: "ann", workspaceSlug: "main" } as Parameters<typeof primaryConnection>[0], userId);
    const [conn] = await db.select().from(s.connection).where(eq(s.connection.workspaceId, wsId));
    const ctx = {
      organizationId: orgId, organizationSlug: "ann", organizationKind: "personal", workspaceId: wsId, workspaceName: "main", oauthClientId: null, userId, connectionId: conn.id, connectionName: conn.name, connectionShortId: conn.shortId, callerRole: "admin", reason: "test", requestId: null, loopLapId: null,
    } as unknown as Parameters<typeof toolSearch>[0];
    const run = async (endpointName: string, inputs: Record<string, unknown> = {}, kind?: string) => {
      const r = await runEndpoint(ctx, { endpointName, instanceAlias: p.alias, inputs, kind });
      if (process.env.SHOW) console.log(`--- ${endpointName}\n${r.text.slice(0, Number(process.env.SHOW))}`);
      return r;
    };
    const finds = async (ask: string, want: string) => {
      const r = await toolSearch(ctx, { query: ask });
      const names = r.ok ? (r.data as { matches: { operationId?: string }[] }).matches.map((m) => m.operationId) : [];
      assert(names.includes(want), `"${ask}" finds ${want}`, names);
    };

    // One lap of a loop whose only step is a workflow, run by Zeqqat itself.
    const lap = async (steps: unknown[], vars: Record<string, { value: string; about: string }>) => {
      const { createLoop } = await import("../../lib/loops/store");
      const { parseDefinition } = await import("../../lib/loops/definition");
      const { approve, startRun, startWorkflowPoller, waitFor, stepRunsOf } = await import("../../lib/workflows/engine");
      const parsed = parseDefinition(
        { trigger: { type: "manual" }, steps: [{ id: "make", title: "Make it", type: "workflow", about: "Makes one and waits for it.", steps }], vars, kpi: { name: "Made", aim: "up" } },
        "growth",
      );
      if (!parsed.ok) throw new Error(`FAIL: a loop can hold it\n${JSON.stringify(parsed, null, 2)}`);
      const loop = await createLoop({ organizationId: orgId, workspaceId: wsId, userId, name: "Maker", description: "One a lap.", kind: "growth", definition: parsed.def, whatChanged: "First version.", why: "Test." } as Parameters<typeof createLoop>[0]);
      const lapId = newId();
      await db.insert(s.loopLap).values({ id: lapId, loopId: loop.id, number: 1, version: 1, workspaceId: wsId, connectionId: conn.id, userId });
      const step = parsed.def.steps[0];
      // Runs the polls that are due, as a server does from its start.
      startWorkflowPoller();
      const started = await startRun(ctx, { loopId: loop.id, lapId, stepId: step.id, steps: step.steps!, onFailure: "cascade", picks: {}, scope: { now: new Date(), lap: 1, vars: Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v.value])), steps: {} } as Parameters<typeof startRun>[1]["scope"] });
      // The first call of a kind that changes something waits for a yes.
      const asked = await waitFor(started.id, 20_000);
      assert(asked.status === "needs_ok" && asked.question && !(await stepRunsOf(started.id)).length, "a loop asks before its first paid call, and sends nothing until then", asked);
      assert(await approve(ctx, asked), "the person says yes");
      const ended = await waitFor(started.id, 40_000);
      const runs = await stepRunsOf(started.id);
      assert(ended.status === "done", "the workflow finishes by itself", { status: ended.status, error: ended.error, runs });
      return runs;
    };
    const logs = async () => JSON.stringify(await db.select().from(s.callLog));
    return { app, db, s, ctx, run, finds, describe: (name: string) => toolDescribe(ctx, { name }), lap, logs, close };
  } catch (err) {
    await close();
    throw err;
  }
}

export function runFlow(name: string, main: () => Promise<void>) {
  main().then(
    () => {
      console.log(`${name} flow passed`);
      process.exit(0);
    },
    (err) => {
      console.error(err ?? "failed with no reason given");
      process.exit(1);
    },
  );
}

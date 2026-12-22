// The whole install-ping loop against a throwaway Postgres, no Next server:
// a "self-hosted" startTelemetry() pings a local HTTP server that hands the
// request to the real /api/telemetry handler running as the hosted edition.
//
//   pnpm exec tsx tests/e2e/telemetry-flow.ts

import { createServer } from "node:http";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54331;
const HTTP_PORT = 54332;

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok - ${msg}`);
}

async function main() {
  // initdb creates the data folder itself, so it owns it even when this
  // runs as root (initdb then runs as another user).
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-telemetry-pg-"));
  chmodSync(parent, 0o777);
  const dataDir = join(parent, "data");
  const pg = new EmbeddedPostgres({ databaseDir: dataDir, port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("zeqqat");

  const server = createServer();
  let closePool = async () => {};
  try {
    Object.assign(process.env, {
      DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/zeqqat`,
      ZEQQAT_PUBLIC_URL: "http://localhost:3000",
      NODE_ENV: "production",
      ZEQQAT_TELEMETRY_URL: `http://localhost:${HTTP_PORT}/api/telemetry`,
    });

    const { db } = await import("../../db");
    const pool = (db as unknown as { $client: { end(): Promise<void>; on(e: string, f: () => void): void } }).$client;
    pool.on("error", () => {}); // Postgres stopping at the end is expected
    closePool = () => pool.end();
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
    const { installIdentity, telemetryInstall } = await import("../../db/schema");
    const { POST } = await import("../../app/api/telemetry/route");
    const { derivedInstallId, startTelemetry } = await import("../../lib/telemetry");
    const { APP_VERSION } = await import("../../lib/version");

    // The receiver: plain node http in front of the real route handler.
    // The handler reads ZEQQAT_EDITION per request, so it runs as cloud here.
    let received = 0;
    server.on("request", async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      process.env.ZEQQAT_EDITION = "cloud";
      const out = await POST(new Request(`http://localhost${req.url}`, { method: "POST", body: Buffer.concat(chunks) }));
      delete process.env.ZEQQAT_EDITION;
      received++;
      res.writeHead(out.status).end();
    });
    await new Promise<void>((r) => server.listen(HTTP_PORT, r));

    // A self-hosted edition answers 404 and stores nothing.
    const selfHosted = await POST(new Request("http://x/api/telemetry", { method: "POST", body: "{}" }));
    assert(selfHosted.status === 404, "a self-hosted install refuses pings");

    process.env.ZEQQAT_EDITION = "cloud";
    const bad = await POST(new Request("http://x/api/telemetry", { method: "POST", body: JSON.stringify({ installId: "x", version: "1", email: "a@b.c" }) }));
    assert(bad.status === 400, "the receiver rejects anything but { installId, version }");
    delete process.env.ZEQQAT_EDITION;

    await startTelemetry();
    for (let i = 0; i < 50 && received === 0; i++) await new Promise((r) => setTimeout(r, 100));
    assert(received === 1, "startTelemetry sends one ping on start");

    const ids = await db.select().from(installIdentity);
    assert(ids.length === 1, "the install got one anonymous id");
    assert(ids[0].id === derivedInstallId(), "a new install's id is the derived one, same as its starting ping");
    const rows = await db.select().from(telemetryInstall);
    assert(rows.length === 1 && rows[0].installId === ids[0].id, "the receiver stored that install");
    assert(rows[0].version === APP_VERSION && rows[0].pingCount === 1, `version ${APP_VERSION}, one ping`);

    // A second ping from the same install updates the row, not a new one.
    process.env.ZEQQAT_EDITION = "cloud";
    await POST(new Request("http://x/api/telemetry", { method: "POST", body: JSON.stringify({ installId: ids[0].id, version: "9.9.9" }) }));
    delete process.env.ZEQQAT_EDITION;
    const after = await db.select().from(telemetryInstall);
    assert(after.length === 1 && after[0].pingCount === 2 && after[0].version === "9.9.9", "a repeat ping updates the same install");

    // Stages: starting creates a row without counting it, failed records the
    // step, ready clears it, and a late starting never overwrites a status.
    const ping = async (body: object) => {
      process.env.ZEQQAT_EDITION = "cloud";
      const r = await POST(new Request("http://x/api/telemetry", { method: "POST", body: JSON.stringify(body) }));
      delete process.env.ZEQQAT_EDITION;
      return r.status;
    };
    const other = "01a1a70f-9c22-7929-8dc9-fc87cd691514";
    const row = async () => (await db.select().from(telemetryInstall)).find((r) => r.installId === other)!;
    await ping({ installId: other, version: "0.9.12", stage: "starting" });
    assert((await row()).status === "starting" && (await row()).pingCount === 0, "a starting ping counts the install as seen, not up");
    await ping({ installId: other, version: "0.9.12", stage: "failed", failedStep: "migrations" });
    let r1 = await row();
    assert(r1.status === "failed" && r1.failedStep === "migrations" && r1.lastFailedAt !== null && r1.pingCount === 0, "a failed ping records which step failed");
    await ping({ installId: other, version: "0.9.12", stage: "ready" });
    await ping({ installId: other, version: "0.9.12", stage: "starting" });
    r1 = await row();
    assert(r1.status === "ready" && r1.failedStep === null && r1.pingCount === 1, "ready clears the failure; a late starting doesn't undo it");
    assert((await ping({ installId: other, version: "1", stage: "failed" })) === 400, "a failed ping must say which step");
    // Usage: replaces the last report, keeps the first time each step was
    // reached, and never counts as a day running.
    await ping({ installId: other, version: "0.12.0", stage: "usage", usage: { apps: ["dokploy"], agent: true, calls7d: "1-10" } });
    r1 = await row();
    const firstApp = r1.firstAppAt?.getTime();
    assert(!!firstApp && !!r1.firstAgentAt && !!r1.firstCallAt && r1.pingCount === 1 && !r1.test, "a usage ping records app, agent and call, and no extra day");
    await ping({ installId: other, version: "0.12.0", stage: "ready", usage: { apps: [], agent: false, calls7d: "0" }, test: true });
    r1 = await row();
    assert(r1.apps?.length === 0 && r1.agent === false && r1.firstAppAt?.getTime() === firstApp && r1.test, "removing the app keeps when it was first connected");
    const own = (await db.select().from(telemetryInstall)).find((r) => r.installId === ids[0].id)!;
    assert(own.usageAt !== null && own.apps?.length === 0 && own.agent === false && own.calls7d === "0", "a real start sends its usage, empty on a fresh install");
    await db.delete(telemetryInstall).where((await import("drizzle-orm")).eq(telemetryInstall.installId, other));

    // The operator stats API's queries run and count this install.
    const { summary, daily, installs } = await import("../../lib/operator");
    const sum = await summary();
    assert(sum.installsSeen === 1 && sum.installsActive7d === 1 && sum.usersTotal === 0, "operator summary counts the install as active");
    assert((await daily(30)).length === 30, "operator daily returns 30 days");
    assert((await installs(10))[0]?.version === "9.9.9", "operator installs lists it");

    console.log("\nall telemetry checks passed");
  } finally {
    server.close();
    await closePool().catch(() => {});
    await pg.stop().catch(() => {});
    rmSync(parent, { recursive: true, force: true });
    process.exit(process.exitCode ?? 0);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

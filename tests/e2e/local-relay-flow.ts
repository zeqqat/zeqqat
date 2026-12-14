// End to end: an MCP server on someone's own computer, reached through
// their Zeqqat MCP URL by way of the Zeqqat CLI (lib/local-relay.ts,
// lib/local-servers.ts, app/api/cli). A real Postgres, the real /api/cli
// handlers behind a plain HTTP server, the real /mcp handler, and the real
// CLI (github.com/zeqqat/cli) running a small stdio MCP server.
// Not part of `pnpm test`. Build the CLI first, then run
//   ZEQQAT_CLI=/path/to/cli pnpm exec tsx tests/e2e/local-relay-flow.ts

import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54343;
let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && extra !== undefined ? `\n      ${JSON.stringify(extra).slice(0, 600)}` : ""}`);
  if (!ok) failures++;
}

async function until<T>(fn: () => Promise<T | null | undefined | false>, ms = 20_000): Promise<T | null> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

type Handler = (req: Request) => Promise<Response>;

// Next.js route handlers take a web Request; this hands them node's.
function serve(routes: Record<string, Handler>) {
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const handler = routes[`${req.method} ${url.pathname}`];
    if (!handler) {
      res.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const ac = new AbortController();
    res.on("close", () => ac.abort());
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    try {
      const out = await handler(new Request(url, { method: req.method, headers, body, signal: ac.signal }));
      res.writeHead(out.status, Object.fromEntries(out.headers.entries()));
      res.end(Buffer.from(await out.arrayBuffer()));
    } catch (err) {
      console.error(`${req.method} ${url.pathname}:`, err);
      if (!res.headersSent) res.writeHead(500);
      res.end(String(err));
    }
  });
}

async function main() {
  const cliDir = process.env.ZEQQAT_CLI;
  if (!cliDir || !existsSync(join(cliDir, "dist/index.js"))) throw new Error("Set ZEQQAT_CLI to a built checkout of github.com/zeqqat/cli.");
  const cliBin = join(cliDir, "dist/index.js");
  const fakeServer = join(cliDir, "test/fixtures/fake-server.mjs");

  const parent = mkdtempSync(join(tmpdir(), "zeqqat-local-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("zeqqat");

  // The routes need the public URL when they load, and the port only exists
  // once the server listens, so the server starts with no routes.
  const routes: Record<string, Handler> = {};
  const http = serve(routes);
  await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

  Object.assign(process.env, {
    DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/zeqqat`,
    ZEQQAT_PUBLIC_URL: base,
    BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
    ZEQQAT_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    ENABLED_AUTH_PROVIDERS: "google",
    GOOGLE_CLIENT_ID: "e2e",
    GOOGLE_CLIENT_SECRET: "e2e",
    ZEQQAT_TELEMETRY: "0",
  });

  const children: ChildProcess[] = [];
  let closePool = async () => {};
  try {
    const { db } = await import("../../db");
    closePool = async () => (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
    const schema = await import("../../db/schema");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
    const { eq } = await import("drizzle-orm");
    const { auth } = await import("../../lib/auth");
    const { makeFirstMcpUrl, fixedMcpUrl } = await import("../../lib/fixed-mcp");
    const { registerClient } = await import("../../lib/oauth-register");
    const { getClientByClientId, createAuthorizationCode, exchangeAuthorizationCode } = await import("../../lib/oauth");
    const { pkceS256 } = await import("../../lib/oauth-crypto");
    const fixed = await import("../../app/mcp/route");
    Object.assign(routes, {
      "POST /api/cli/login": (await import("../../app/api/cli/login/route")).POST,
      "POST /api/cli/login/poll": (await import("../../app/api/cli/login/poll/route")).POST,
      "POST /api/cli/servers": (await import("../../app/api/cli/servers/route")).POST,
      "POST /api/cli/poll": (await import("../../app/api/cli/poll/route")).POST,
      "POST /api/cli/result": (await import("../../app/api/cli/result/route")).POST,
      "POST /api/cli/logout": (await import("../../app/api/cli/logout/route")).POST,
      "GET /api/cli/me": (await import("../../app/api/cli/me/route")).GET,
    });

    // A person with an MCP URL, and an agent signed in to it.
    const ctxAuth = await auth.$context;
    const user = await ctxAuth.internalAdapter.createUser({ name: "Gaita", email: "local@example.com", emailVerified: true }, { method: "admin" });
    const conn = (await makeFirstMcpUrl(user.id))!;
    const redirect = "https://claude.ai/api/mcp/auth_callback";
    const reg = await registerClient({ client_name: "Claude", redirect_uris: [redirect] });
    const client = await getClientByClientId(reg.client_id);
    const verifier = randomBytes(32).toString("base64url");
    const code = await createAuthorizationCode({
      oauthClientId: client!.id,
      userId: user.id,
      workspaceId: conn.workspaceId,
      connectionId: conn.id,
      redirectUri: redirect,
      codeChallenge: pkceS256(verifier),
      scope: "mcp",
    });
    const { access_token: token } = await exchangeAuthorizationCode({ code, clientId: reg.client_id, redirectUri: redirect, codeVerifier: verifier, resource: fixedMcpUrl() });
    let rpc = 0;
    const agent = async (tool: string, args: Record<string, unknown>) => {
      const res = await fixed.POST(
        new Request(`${base}/mcp`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
          body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method: "tools/call", params: { name: tool, arguments: { reason: "Look at my Blender scene", ...args } } }),
        }),
      );
      // When the tool list changed (it did: the computer's tools arrived),
      // the answer is a stream with the notification first.
      const raw = await res.text();
      const datas = raw.split("\n").filter((l) => l.startsWith("data: "));
      const body = JSON.parse(datas.length ? datas[datas.length - 1].slice(6) : raw);
      const text = (body.result?.content ?? []).map((c: { text?: string }) => c.text ?? "").join("\n");
      return { isError: !!body.result?.isError, text };
    };

    // The CLI, with its own config file.
    const env = { ...process.env, ZEQQAT_CONFIG: join(parent, "cli.json") };
    const cli = (args: string[]) => {
      const child = spawn(process.execPath, [cliBin, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
      children.push(child);
      let out = "";
      child.stdout!.on("data", (d) => (out += d));
      child.stderr!.on("data", (d) => (out += d));
      const done = new Promise<number>((r) => child.on("exit", (c) => r(c ?? 1)));
      return { child, done, out: () => out };
    };

    const login = cli(["login", "--url", base, "--name", "test-laptop", "--no-browser"]);
    const userCode = await until(async () => /code: ([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(login.out())?.[1]);
    check("login prints a code to compare", !!userCode, login.out());
    check("and the page to approve it on", login.out().includes(`${base}/oauth/device?code=`), login.out());
    // What approveCliLoginAction does once the person presses Approve.
    await db
      .update(schema.cliLogin)
      .set({ status: "approved", userId: user.id, workspaceId: conn.workspaceId })
      .where(eq(schema.cliLogin.userCode, userCode!));
    check("login finishes once approved", (await login.done) === 0, login.out());
    const devices = await db.select().from(schema.cliDevice);
    check("one computer is signed in", devices.length === 1 && devices[0].name === "test-laptop", devices);
    const savedToken = JSON.parse(readFileSync(env.ZEQQAT_CONFIG, "utf8")).token as string;
    check("the CLI keeps its token", savedToken.startsWith("zqd_"));
    check("Zeqqat keeps only its hash", devices[0].tokenHash.length === 64 && !JSON.stringify(devices[0]).includes(savedToken));
    const logins = await db.select().from(schema.cliLogin);
    check("the code can't be used again", logins.every((l) => l.status === "claimed"), logins);

    const add = cli(["add", "blender", "--", process.execPath, fakeServer]);
    check("add saves the server", (await add.done) === 0, add.out());

    const start = cli(["start"]);
    const inst = await until(async () => (await db.select().from(schema.instance).where(eq(schema.instance.localServer, "blender")))[0]);
    check("start puts the server in Zeqqat as an instance", !!inst, start.out());
    check("tied to this computer", inst?.localDeviceId === devices[0].id && (inst?.baseUrl ?? "").startsWith("zeqqat-local://"), inst);
    const grant = await db.select().from(schema.connectionGrant).where(eq(schema.connectionGrant.instanceId, inst!.id));
    check("and on the person's MCP URL", grant.length === 1 && grant[0].connectionId === conn.id, grant);
    const eps = await db.select().from(schema.apiEndpoint).where(eq(schema.apiEndpoint.integrationId, inst!.integrationId));
    const kinds = Object.fromEntries(eps.map((e) => [e.name, e.kind]));
    check("its read tool is a read", kinds.get_scene_info === "read", kinds);
    check("its code-running tool is a delete", kinds.execute_code === "delete", kinds);
    check("the CLI says it's blocked", !!(await until(async () => start.out().includes("execute_code runs code"))), start.out());

    const search = await agent("zeqqat_search", { query: "scene" });
    check("the agent finds the tool", search.text.includes("get_scene_info"), search.text.slice(0, 400));

    const read = await agent("zeqqat_read", { name: "get_scene_info", instance: "blender", inputs: {} });
    check("a read runs on the computer and comes back", !read.isError && read.text.includes("Cube"), read);
    const log = await db.select().from(schema.callLog).where(eq(schema.callLog.instanceId, inst!.id));
    check("and is logged", log.length === 1 && log[0].outcome === "ok", log.map((l) => [l.outcome, l.toolName]));
    check("as going through the CLI", JSON.stringify(log[0]?.outboundRequest ?? {}).includes("Zeqqat CLI"), log[0]?.outboundRequest);

    const blocked = await agent("zeqqat_delete", { name: "execute_code", instance: "blender", inputs: { code: "print(1)" } });
    check("running code is refused by default", blocked.isError && !blocked.text.includes("ran print(1)"), blocked);
    check("and never reaches the computer", !start.out().includes("execute_code ok"), start.out());

    await db.update(schema.connectionGrant).set({ allowDelete: true }).where(eq(schema.connectionGrant.instanceId, inst!.id));
    await db.update(schema.instanceGrant).set({ allowDelete: true }).where(eq(schema.instanceGrant.instanceId, inst!.id));
    const allowed = await agent("zeqqat_delete", { name: "execute_code", instance: "blender", inputs: { code: "print(1)" } });
    check("once allowed on purpose, it runs", !allowed.isError && allowed.text.includes("ran print(1)"), allowed);

    const me = await fetch(`${base}/api/cli/me`, { headers: { authorization: `Bearer ${savedToken}` } });
    const meBody = await me.json();
    check("status names the account and server", me.ok && meBody.servers?.[0]?.name === "blender", meBody);

    // The computer goes away.
    start.child.kill("SIGINT");
    await start.done;
    await db.update(schema.cliDevice).set({ lastSeenAt: new Date(Date.now() - 5 * 60_000) }).where(eq(schema.cliDevice.id, devices[0].id));
    const offline = await agent("zeqqat_read", { name: "get_scene_info", instance: "blender", inputs: {} });
    check("with the CLI stopped, the agent is told to start it", offline.isError && offline.text.includes("zeqqat start"), offline);
    const all = await db.select().from(schema.callLog).where(eq(schema.callLog.instanceId, inst!.id));
    const last = all.sort((a, b) => +b.createdAt - +a.createdAt)[0];
    check("and that attempt is logged too", all.length >= 3 && last.outcome !== "ok", all.map((l) => [l.toolName, l.outcome]));
    const left = await db.select().from(schema.relayCall);
    check("no call is left waiting", left.length === 0, left);

    const logout = cli(["logout"]);
    check("logout works", (await logout.done) === 0, logout.out());
    const after = await db.select().from(schema.cliDevice);
    check("and the token stops working", !!after[0].revokedAt);
    const relogged = cli(["status"]);
    check("status then asks to sign in", (await relogged.done) !== 0 && relogged.out().includes("zeqqat login"), relogged.out());
  } finally {
    for (const c of children) if (c.exitCode === null) c.kill("SIGKILL");
    http.closeAllConnections();
    http.close();
    await closePool();
    await pg.stop();
  }
  console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

// End to end: zeqqat.com/mcp, the one address everyone pastes into their
// agent (lib/fixed-mcp.ts). A real Postgres and the real OAuth and MCP
// handlers. A brand new user with no workspace connects an agent through
// /mcp: Zeqqat makes their first MCP URL, the token works on /mcp and on
// that MCP URL, and nothing works without a token.
// Not part of `pnpm test`. Run it with
//   pnpm exec tsx tests/e2e/fixed-mcp-flow.ts

import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54341;
let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && extra !== undefined ? `\n      ${JSON.stringify(extra)}` : ""}`);
  if (!ok) failures++;
}

async function main() {
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-fixed-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("zeqqat");
  Object.assign(process.env, {
    DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/zeqqat`,
    ZEQQAT_PUBLIC_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
    ZEQQAT_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    ENABLED_AUTH_PROVIDERS: "google",
    GOOGLE_CLIENT_ID: "e2e",
    GOOGLE_CLIENT_SECRET: "e2e",
  });
  let closePool = async () => {};
  try {
    const { db } = await import("../../db");
    closePool = async () => (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
    const schema = await import("../../db/schema");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
    const { eq } = await import("drizzle-orm");
    const { auth } = await import("../../lib/auth");
    const { makeFirstMcpUrl, usableConnections, isFixedResource, fixedMcpUrl } = await import("../../lib/fixed-mcp");
    const { registerClient } = await import("../../lib/oauth-register");
    const { getClientByClientId, createAuthorizationCode, exchangeAuthorizationCode } = await import("../../lib/oauth");
    const { pkceS256 } = await import("../../lib/oauth-crypto");
    const { resolveBearerToken } = await import("../../lib/mcp-auth");
    const fixed = await import("../../app/mcp/route");
    const wellKnown = await import("../../app/.well-known/oauth-protected-resource/[...path]/route");

    const ctxAuth = await auth.$context;
    const user = await ctxAuth.internalAdapter.createUser({ name: "New User", email: "new@example.com", emailVerified: true }, { method: "admin" });
    const other = await ctxAuth.internalAdapter.createUser({ name: "Other", email: "other@example.com", emailVerified: true }, { method: "admin" });

    check("the fixed address is recognised", isFixedResource("http://localhost:3000/mcp") && isFixedResource("http://localhost:3000/mcp/"));
    check("an MCP URL is not the fixed address", !isFixedResource("http://localhost:3000/gaita/mcp/default/ab12") && !isFixedResource("https://evil.example/mcp"));

    const meta = await (await wellKnown.GET(new Request("http://localhost/x"), { params: Promise.resolve({ path: ["mcp"] }) })).json();
    check("its resource document names /mcp", meta.resource === fixedMcpUrl(), meta);

    let rpc = 0;
    const call = (token: string | null, method: string, params?: unknown) =>
      fixed.POST(
        new Request("http://localhost:3000/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method, params }),
        }),
      );

    const anon = await call(null, "initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "t", version: "1" } });
    check("no token: 401", anon.status === 401);
    check("and it points at /mcp's resource document", (anon.headers.get("www-authenticate") ?? "").includes("/.well-known/oauth-protected-resource/mcp"));
    check("a made-up token: 401", (await call("nope", "tools/list")).status === 401);

    check("a new user has no MCP URL", (await usableConnections(user.id)).length === 0);
    const conn = await makeFirstMcpUrl(user.id);
    check("Zeqqat makes their first one", !!conn && conn.authMode === "members", conn);
    const again = await makeFirstMcpUrl(user.id);
    check("asking again doesn't make a second", again?.id === conn?.id && (await usableConnections(user.id)).length === 1);
    const wss = await db.select().from(schema.workspace);
    check("in one workspace called default", wss.length === 1 && wss[0].slug === "default");
    check("the other user still has none", (await usableConnections(other.id)).length === 0);

    const redirect = "https://claude.ai/api/mcp/auth_callback";
    const reg = await registerClient({ client_name: "Claude", redirect_uris: [redirect] });
    const client = await getClientByClientId(reg.client_id);
    const verifier = randomBytes(32).toString("base64url");
    const code = await createAuthorizationCode({
      oauthClientId: client!.id,
      userId: user.id,
      workspaceId: conn!.workspaceId,
      connectionId: conn!.id,
      redirectUri: redirect,
      codeChallenge: pkceS256(verifier),
      scope: "mcp",
    });
    const t = await exchangeAuthorizationCode({ code, clientId: reg.client_id, redirectUri: redirect, codeVerifier: verifier, resource: fixedMcpUrl() });
    check("the code exchanges with resource /mcp", !!t.access_token);

    const init = await call(t.access_token, "initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "claude-ai", version: "1" } });
    check("initialize on /mcp works", init.status === 200, init.status);
    const list = await (await call(t.access_token, "tools/list")).json();
    const names = (list.result?.tools ?? []).map((x: { name: string }) => x.name);
    check("tools/list on /mcp lists Zeqqat's tools", names.includes("zeqqat_whoami") && names.includes("zeqqat_search"), names);
    const who = JSON.stringify(await (await call(t.access_token, "tools/call", { name: "zeqqat_whoami", arguments: {} })).json());
    check("whoami names the MCP URL it picked", who.includes(conn!.shortId), who.slice(0, 400));

    const perUrl = await resolveBearerToken(new Request("http://x", { headers: { authorization: `Bearer ${t.access_token}` } }), { connectionId: conn!.id, workspaceId: conn!.workspaceId });
    check("the same token works on the MCP URL itself", !!perUrl);

    await db.update(schema.oauthGrant).set({ revokedAt: new Date() }).where(eq(schema.oauthGrant.connectionId, conn!.id));
    check("disconnected: 401 on /mcp", (await call(t.access_token, "tools/list")).status === 401);

    const get = await fixed.GET();
    check("GET is 405, never a page", get.status === 405);
  } finally {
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

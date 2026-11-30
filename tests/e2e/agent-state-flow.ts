// End to end: what Zeqqat knows about a connected agent. A real Postgres,
// the real OAuth and MCP handlers, an agent that registers itself (DCR)
// like ChatGPT does. Covers: what the agent says about itself, last seen,
// its history, an old tool list with versions and what changed (to the
// agent and to the person), a reconnect that registers again (counts once,
// clears the old list), disconnecting (banner gone too) and a sign-in that
// ran out (counts as disconnected).
// Not part of `pnpm test`. Run it with
//   pnpm exec tsx tests/e2e/agent-state-flow.ts

import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54337;
let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && extra !== undefined ? `\n      ${JSON.stringify(extra)}` : ""}`);
  if (!ok) failures++;
}

async function main() {
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-agents-pg-"));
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
    const { and, eq } = await import("drizzle-orm");
    const { auth } = await import("../../lib/auth");
    const { listUserWorkspaces } = await import("../../lib/workspace");
    const { primaryConnection } = await import("../../lib/connections");
    const { newId } = await import("../../lib/id");
    const { serveMcp } = await import("../../lib/mcp-server");
    const { resolveBearerToken } = await import("../../lib/mcp-auth");
    const { registerClient } = await import("../../lib/oauth-register");
    const { getClientByClientId, createAuthorizationCode, exchangeAuthorizationCode } = await import("../../lib/oauth");
    const { pkceS256 } = await import("../../lib/oauth-crypto");
    const { listAgents, myConnected, disconnectAgent } = await import("../../lib/agent-list");
    const { agentEvents } = await import("../../lib/agent-live");
    const { staleForUser, toolListState } = await import("../../lib/tools-changed");
    const { APP_VERSION } = await import("../../lib/version");

    const ctxAuth = await auth.$context;
    const user = await ctxAuth.internalAdapter.createUser({ name: "Test User", email: "test@example.com", emailVerified: true }, { method: "admin" });
    const [own] = await db.select().from(schema.organization).where(and(eq(schema.organization.ownerUserId, user.id), eq(schema.organization.kind, "personal")));
    await db.insert(schema.workspace).values({ id: newId(), organizationId: own.id, slug: "production", name: "production", setupCompletedAt: new Date() });
    const [ws] = await listUserWorkspaces(user.id);
    const conn = await primaryConnection(ws, user.id);
    const redirect = "https://chatgpt.com/connector_platform_oauth_redirect";

    // Connect like ChatGPT: register, authorize, exchange the code.
    async function connect() {
      const reg = await registerClient({ client_name: "ChatGPT", redirect_uris: [redirect] });
      const client = await getClientByClientId(reg.client_id);
      const verifier = randomBytes(32).toString("base64url");
      const code = await createAuthorizationCode({
        oauthClientId: client!.id,
        userId: user.id,
        workspaceId: ws.workspaceId,
        connectionId: conn.id,
        redirectUri: redirect,
        codeChallenge: pkceS256(verifier),
        scope: "mcp",
      });
      const t = await exchangeAuthorizationCode({ code, clientId: reg.client_id, redirectUri: redirect, codeVerifier: verifier });
      return t.access_token;
    }
    let rpc = 0;
    async function mcp(token: string, method: string, params?: unknown) {
      const req = (h: Record<string, string>) =>
        new Request("http://localhost/mcp", { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method, params }) });
      const ctx = await resolveBearerToken(req({ authorization: `Bearer ${token}` }), { connectionId: conn.id, workspaceId: ws.workspaceId });
      if (!ctx) throw new Error("token refused");
      ctx.connectionName = conn.name;
      return (await serveMcp(req({}), ctx, `t:${rpc}`)).json();
    }
    const whoami = (token: string) => mcp(token, "tools/call", { name: "zeqqat_whoami", arguments: {} });
    const agents = () => listAgents(user.id, [ws]);

    // 1. Connect, say who it is, fetch the list, call.
    const a = await connect();
    await mcp(a, "initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "openai-mcp", version: "1.0.0" } });
    await mcp(a, "tools/list");
    await whoami(a);
    let list = await agents();
    check("one ChatGPT agent", list.length === 1 && list[0].host.toLowerCase().includes("chatgpt"), list.map((x) => x.host));
    check("its app and MCP version are kept", list[0]?.app.name === "openai-mcp" && list[0]?.app.version === "1.0.0" && list[0]?.app.protocol === "2025-06-18", list[0]?.app);
    check("last seen is set", !!list[0]?.lastSeen);
    check("history: connected, then got a tool list", JSON.stringify((await agentEvents(list[0].grantIds)).map((e) => e.kind).reverse()) === JSON.stringify(["connected", "tools"]));
    check("not on an old list", !list[0].stale && (await staleForUser(user.id)).length === 0);

    // 2. An update: the list it has is from 0.9.5, one tool gone and a description changed.
    const [row] = await db.select().from(schema.toolsSeen);
    const seenTools = { ...(row.seenTools ?? {}) };
    seenTools["zeqqat_old_tool"] = { description: "x", inputs: "x", outputs: "x", title: "x" };
    seenTools["zeqqat_whoami"] = { ...seenTools["zeqqat_whoami"], inputs: "changed" };
    await db.update(schema.toolsSeen).set({ fingerprint: "old", seenVersion: "0.9.5", seenTools });
    const res = JSON.stringify(await whoami(a));
    check("the agent is told the versions", res.includes("v0.9.5") && res.includes(`v${APP_VERSION}`), res.slice(0, 600));
    check("and what changed", res.includes("zeqqat_old_tool") && res.includes("zeqqat_whoami (inputs)"));
    check("and where the person can see it", res.includes("?tab=tools"));
    check("and to reconnect", res.includes("reconnect Zeqqat in ChatGPT"));
    const banner = await staleForUser(user.id);
    check("the banner lists it with both versions", banner.length === 1 && banner[0].from === "0.9.5" && banner[0].to === APP_VERSION && banner[0].changes.includes("?tab=tools"), banner);
    list = await agents();
    check("the card is flagged", list[0].stale);
    const state = await toolListState(conn.id, user.id, list[0].oauthClientIds);
    check("the Tools tab shows the removed and changed tools", !!state?.behind && state.diff!.removed.includes("zeqqat_old_tool") && state.diff!.changed.some((c) => c.name === "zeqqat_whoami"), state);

    // 3. Only a description changed: the agent may wait, no banner.
    const desc = { ...(row.seenTools ?? {}) };
    desc["zeqqat_whoami"] = { ...desc["zeqqat_whoami"], description: "old words" };
    await db.update(schema.toolsSeen).set({ fingerprint: "old2", seenVersion: "0.9.5", seenTools: desc });
    const res2 = JSON.stringify(await whoami(a));
    check("wording only: the agent hears reconnecting can wait", res2.includes("reconnecting can wait"), res2.slice(0, 500));
    check("wording only: no banner", (await staleForUser(user.id)).filter((e) => !e.wordingOnly).length === 0);
    await db.update(schema.toolsSeen).set({ fingerprint: "old", seenVersion: "0.9.5", seenTools });

    // 4. Reconnect: ChatGPT registers again. Still one agent; the new list clears it.
    const b = await connect();
    await mcp(b, "tools/list");
    await whoami(b);
    list = await agents();
    check("after reconnecting, still one ChatGPT", list.length === 1, list.map((x) => x.oauthClientIds));
    check("it holds both registrations", list[0]?.oauthClientIds.length === 2);
    check("and is no longer flagged", !list[0].stale);
    check("the banner is gone", (await staleForUser(user.id)).length === 0);
    check("history says reconnected", (await agentEvents(list[0].grantIds)).some((e) => e.kind === "reconnected"));

    // 5. The old registration goes stale again but isn't what ChatGPT uses: still no banner.
    await db.update(schema.toolsSeen).set({ fingerprint: "old" }).where(eq(schema.toolsSeen.key, `${conn.id}:${user.id}:${list[0].oauthClientIds[0]}`));
    check("a left-behind registration doesn't bring the banner back", (await staleForUser(user.id)).length === 0);

    // 6. Disconnect in Zeqqat: gone from the page and the banner.
    await db.update(schema.toolsSeen).set({ fingerprint: "old" });
    check("(the banner is back before disconnecting)", (await staleForUser(user.id)).length === 1);
    const grantIds = list[0].grantIds;
    await disconnectAgent(list[0], user.id);
    check("disconnected: no agents", (await agents()).length === 0);
    check("disconnected: no banner", (await staleForUser(user.id)).length === 0);
    check("disconnected: history names who", (await agentEvents(grantIds)).some((e) => e.kind === "disconnected" && e.byUserId === user.id));

    // 7. A sign-in that ran out counts as disconnected.
    const c = await connect();
    await mcp(c, "tools/list");
    check("connected again", (await agents()).length === 1 && Object.keys(await myConnected(user.id, [conn.id])).length === 1);
    await db.update(schema.oauthToken).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.oauthToken.kind, "refresh"));
    check("refresh token ran out: not listed", (await agents()).length === 0);
    check("refresh token ran out: connect page doesn't tick it", Object.keys(await myConnected(user.id, [conn.id])).length === 0);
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

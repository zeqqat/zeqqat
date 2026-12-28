// End to end: an AI signs its person up from a pasted prompt
// (lib/agent-signup.ts), against the production build with a real Postgres
// and a real sign-in by emailed code. The pages are used the way a browser
// without JavaScript would: fetched, and their forms posted. The browser
// side is tests/e2e/agent-signup.spec.ts.
// Not part of `pnpm test`. Run it with
//   pnpm build && pnpm exec tsx tests/e2e/agent-signup-flow.ts

import { startCloud } from "./cloud-server";
import { formOf, Person } from "./person";

let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && extra !== undefined ? `\n      ${typeof extra === "string" ? extra.slice(0, 600) : JSON.stringify(extra)}` : ""}`);
  if (!ok) failures++;
}

const CLAIM = "urn:workos:agent-auth:grant-type:claim";
const JWT = "urn:ietf:params:oauth:grant-type:jwt-bearer";
let ipN = 1;

function agent(base: string, ip = `10.2.0.${ipN++}`) {
  const post = async (path: string, body: unknown) => {
    const form = body instanceof URLSearchParams;
    const res = await fetch(`${base}${path}`, { method: "POST", headers: { "x-forwarded-for": ip, "content-type": form ? "application/x-www-form-urlencoded" : "application/json" }, body: form ? body : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
  };
  return {
    post,
    register: async (email: string, client_name = "Claude Code") => (await post("/agent/identity", { type: "service_auth", login_hint: email, client_name })).json,
    poll: (claim_token: string) => post("/oauth/token", new URLSearchParams({ grant_type: CLAIM, claim_token })),
    mcp: async (token: string, path = "/mcp", method = "tools/call", params: unknown = { name: "zeqqat_whoami", arguments: {} }) => {
      const res = await fetch(new URL(path, base), {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      return { status: res.status, text: await res.text() };
    },
  };
}
const link = (r: { claim?: { verification_uri: string }; claim_attempt?: { verification_uri: string } }) => new URL((r.claim ?? r.claim_attempt)!.verification_uri).pathname + new URL((r.claim ?? r.claim_attempt)!.verification_uri).search;

async function main() {
  let logs = "";
  const secrets: string[] = [];
  const cloud = await startCloud({ onLog: (s) => (logs += s) });
  const base = cloud.env.ZEQQAT_PUBLIC_URL;
  Object.assign(process.env, cloud.env);
  const { db } = await import("../../db");
  const s = await import("../../db/schema");
  const { eq, sql } = await import("drizzle-orm");
  const closePool = () => (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  const later = (id: string, minutes: number) =>
    db.update(s.agentRegistration).set({ codeExpiresAt: sql`${s.agentRegistration.codeExpiresAt} - ${`${minutes} minutes`}::interval`, expiresAt: sql`${s.agentRegistration.expiresAt} - ${`${minutes} minutes`}::interval` }).where(eq(s.agentRegistration.id, id));
  const rested = (id: string) => db.update(s.agentRegistration).set({ lastPolledAt: null }).where(eq(s.agentRegistration.id, id));
  let self: Awaited<ReturnType<typeof startCloud>> | null = null;

  try {
    console.log("\n# What an AI finds");
    const as = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
    check("discovery has the agent_auth block", as.agent_auth?.identity_endpoint === `${base}/agent/identity` && as.agent_auth?.skill === `${base}/auth.md` && as.grant_types_supported.includes(CLAIM), as);
    const pr = await (await fetch(`${base}/.well-known/oauth-protected-resource`)).json();
    check("the root resource document points at /mcp", pr.resource === `${base}/mcp` && pr.authorization_servers[0] === base, pr);
    const md = await fetch(`${base}/auth.md`);
    const text = await md.text();
    check("/auth.md is Markdown with this install's address and no other", (md.headers.get("content-type") ?? "").startsWith("text/markdown") && text.includes(`${base}/agent/identity`) && !text.includes("https://zeqqat.com"));
    check("the home page shows the prompt", (await (await fetch(base)).text()).includes("/auth.md to sign me in"));

    console.log("\n# Someone new");
    const ada = new Person(base, "ada@example.com");
    const a1 = agent(base);
    const r1 = await a1.register(ada.email, "Claude Code 2.1 <b>claude.ai</b>");
    secrets.push(r1.claim_token, r1.claim.user_code);
    check("the AI gets a claim token, a code and a link", /^zq_claim_/.test(r1.claim_token) && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(r1.claim.user_code) && r1.claim.expires_in === 600 && r1.claim.interval === 5 && r1.registration_type === "service_auth", r1);
    check("the link doesn't hold the code or the claim token", !r1.claim.verification_uri.includes(r1.claim.user_code) && !r1.claim.verification_uri.includes(r1.claim_token));
    const p1 = await a1.poll(r1.claim_token);
    check("polling says pending", p1.status === 400 && p1.json.error === "authorization_pending", p1.json);
    check("polling too fast says slow_down", (await a1.poll(r1.claim_token)).json.error === "slow_down");
    const out = await ada.page(link(r1));
    check("signed out: asks to sign in as that email", out.status === 200 && out.html.includes("ada@example.com") && out.html.includes("This makes your account"), out.html);
    check("and shows neither the code nor a way to allow", !out.html.includes(r1.claim.user_code) && !out.html.includes("Allow"));
    const signed = await ada.signIn();
    check("the emailed code makes the account", signed.ok, signed.status);
    const page = await ada.page(link(r1));
    check("signed in: asks for the code", page.html.includes("Type the code from your AI") && page.html.includes("ABCD-EFGH"), page.html);
    check("the name is shown as a claim, cleaned", page.html.includes("It calls itself <b>Claude Code 2.1 b claude ai b</b>"), /It calls itself.{0,120}/.exec(page.html)?.[0]);
    check("the page doesn't give the code away", !page.html.includes(r1.claim.user_code));
    check("no account or MCP URL was needed first", page.html.includes("the apps you add to Zeqqat next"));
    const wrong = await ada.answer(link(r1), "allow", { code: "AAAA-AAAA" });
    check("a wrong code is refused", wrong.includes("error=code"), wrong);
    check("and says so on the page", (await ada.page(new URL(wrong, base).pathname + new URL(wrong, base).search)).html.includes("That code isn&#x27;t right"));
    check("still nothing for the AI", (await rested(r1.registration_id), (await a1.poll(r1.claim_token)).json.error) === "authorization_pending");
    const ok = await ada.answer(link(r1), "allow", { code: r1.claim.user_code.toLowerCase().replace("-", " ") });
    check("the right code, typed loosely, allows it", ok.includes("done=approved"), ok);
    check("the page says what to tell the AI", (await ada.page(ok)).html.includes("I allowed it on Zeqqat. Carry on."));
    const [t1, t1b] = await Promise.all([a1.poll(r1.claim_token), a1.poll(r1.claim_token)]);
    const got = t1.status === 200 ? t1 : t1b;
    const lost = t1.status === 200 ? t1b : t1;
    check("the AI gets its access, once even with two polls at once", got.status === 200 && lost.json.error === "invalid_grant", [t1.json, t1b.json]);
    check("in a shape the standard names", got.json.token_type === "Bearer" && got.json.expires_in === 2592000 && got.json.scope === "mcp" && got.json.identity_assertion.split(".").length === 3 && !!got.json.assertion_expires, Object.keys(got.json));
    check("never cached", got.headers.get("cache-control") === "no-store");
    const token = got.json.access_token as string;
    secrets.push(token, got.json.identity_assertion);
    const who = await a1.mcp(token);
    check("and it works on /mcp", who.status === 200 && who.text.includes("ada") && who.text.includes("mcpUrl"), who.text);
    const wss = await db.select().from(s.workspace);
    check("their first workspace was made on the way", wss.length === 1 && wss[0].slug === "default", wss);
    const agents = await ada.page(`/ada/agents`);
    check("it shows on their Agents page", agents.status === 200 && agents.html.includes("Claude Code"), agents.location ?? agents.html.slice(0, 400));
    check("its first call isn't told to reconnect", !who.text.includes("out of date") && !who.text.startsWith("event:"), who.text);
    const add = await ada.page(`/ada/default/apps/add`);
    check("the page to add an app opens for them", add.status === 200 && add.html.includes("Its address and an API key") && !add.html.includes("old Zeqqat tool list"), add.location ?? add.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
    const [one] = await db.select({ id: s.oauthGrant.id }).from(s.oauthGrant);
    const manage = await ada.page(`/ada/default/agents/${one.id}?tab=manage`);
    check("and the one to disconnect the AI, before any app", manage.html.includes("Disconnect"), manage.location ?? manage.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
    const dump = JSON.stringify([await db.select().from(s.agentRegistration), await db.select().from(s.oauthToken), await db.select().from(s.oauthClient), await db.select().from(s.agentEvent)]);
    check("the database holds no code or token, only hashes", secrets.every((x) => !dump.includes(x)));

    console.log("\n# The access itself");
    const [row] = await db.select().from(s.oauthToken).where(eq(s.oauthToken.kind, "agent"));
    await db.update(s.oauthToken).set({ expiresAt: new Date(Date.now() + 5 * 86400_000) }).where(eq(s.oauthToken.id, row.id));
    await a1.mcp(token);
    const [kept] = await db.select().from(s.oauthToken).where(eq(s.oauthToken.id, row.id));
    check("using it keeps it alive for 30 days", kept.expiresAt.getTime() > Date.now() + 29 * 86400_000, kept.expiresAt);
    await db.update(s.oauthToken).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(s.oauthToken.id, row.id));
    check("unused past its end: refused", (await a1.mcp(token)).status === 401);
    const trade = (assertion: string, resource?: string) => a1.post("/oauth/token", new URLSearchParams({ grant_type: JWT, assertion, ...(resource ? { resource } : {}) }));
    const t2 = await trade(got.json.identity_assertion, `${base}/mcp`);
    check("the assertion gets a new one", t2.status === 200 && (await a1.mcp(t2.json.access_token)).status === 200, t2.json);
    check("but not for another address", (await trade(got.json.identity_assertion, `${base}/ada/mcp/other/zzzz`)).json.error === "invalid_target");
    const bent = got.json.identity_assertion.slice(0, -3) + (got.json.identity_assertion.endsWith("AAA") ? "BBB" : "AAA");
    check("a changed assertion is refused", (await trade(bent)).json.error === "invalid_grant" && (await trade("x")).json.error === "invalid_grant");
    check("the assertion is no bearer token, and the token no assertion", (await a1.mcp(got.json.identity_assertion)).status === 401 && (await trade(t2.json.access_token)).json.error === "invalid_grant");
    check("nor a refresh token", (await a1.post("/oauth/token", new URLSearchParams({ grant_type: "refresh_token", refresh_token: got.json.identity_assertion, client_id: "x" }))).json.error === "invalid_grant");
    await fetch(`${base}/oauth/revoke`, { method: "POST", body: new URLSearchParams({ token: t2.json.access_token }) });
    check("the AI can revoke its own token", (await a1.mcp(t2.json.access_token)).status === 401);
    const t3 = (await trade(got.json.identity_assertion)).json.access_token;
    const { listAgents, disconnectAgent } = await import("../../lib/agent-list");
    const [adaUser] = await db.select().from(s.user).where(eq(s.user.email, ada.email));
    const mine = await listAgents(adaUser.id, [{ workspaceId: wss[0].id, wsRole: "admin" }]);
    check("one agent is listed", mine.length === 1 && mine[0].host.startsWith("Claude Code"), mine.map((m) => m.host));
    await disconnectAgent(mine[0], adaUser.id);
    check("disconnected in Zeqqat: refused at once", (await a1.mcp(t3)).status === 401);
    check("and the assertion is dead too", (await trade(got.json.identity_assertion)).json.error === "invalid_grant");
    check("and it is off the list", (await listAgents(adaUser.id, [{ workspaceId: wss[0].id, wsRole: "admin" }])).length === 0);

    console.log("\n# Someone who has an account");
    const a2 = agent(base);
    const same = (x: { status: number; json: Record<string, unknown> }) => JSON.stringify([x.status, Object.keys(x.json), Object.keys(x.json.claim as object)]);
    const known = await a2.post("/agent/identity", { type: "service_auth", login_hint: ada.email });
    const unknown = await a2.post("/agent/identity", { type: "service_auth", login_hint: "nobody@example.com" });
    check("the answer doesn't tell whether an email has an account", same(known) === same(unknown));
    const strip = (h: string, e: string) => h.replaceAll(e, "E").replace(/request=[^"&]*|zq_req_[\w-]+|nonce="[^"]*"/g, "");
    const stranger = new Person(base, "stranger@example.com");
    check("nor does the page", strip((await stranger.page(link(known.json as never))).html, ada.email) === strip((await stranger.page(link(unknown.json as never))).html, "nobody@example.com"));
    const { createConnection } = await import("../../lib/connections");
    const second = await createConnection({ organizationId: wss[0].organizationId, workspaceId: wss[0].id, name: "second", createdByUserId: adaUser.id } as never).catch((e: Error) => e);
    const { usableConnections } = await import("../../lib/fixed-mcp");
    const urls = await usableConnections(adaUser.id);
    check("(she has two MCP URLs now)", urls.length === 2, String(second));
    const r2 = await a2.register(ada.email, "Cursor");
    const choose = await ada.page(link(r2));
    check("she picks which MCP URL it gets", choose.html.includes("Which MCP URL should it use?") && urls.every((u) => choose.html.includes(u.url)));
    const pick = urls.find((u) => u.name === "second")!;
    check("a made-up MCP URL is refused", (await ada.answer(link(r2), "allow", { code: r2.claim.user_code, connection_id: "0193b0f0-0000-7000-8000-000000000000" })).includes("error=url"));
    check("allowed on the one she picked", (await ada.answer(link(r2), "allow", { code: r2.claim.user_code, connection_id: pick.id })).includes("done=approved"));
    const g2 = (await a2.poll(r2.claim_token)).json;
    const path = (u: string) => new URL(u).pathname;
    check("it works there and on /mcp", (await a2.mcp(g2.access_token, path(pick.url))).status === 200 && (await a2.mcp(g2.access_token)).text.includes(pick.shortId));
    check("and not on her other MCP URL", (await a2.mcp(g2.access_token, path(urls.find((u) => u.name !== "second")!.url))).status === 401);

    console.log("\n# Wrong, late and refused");
    const a3 = agent(base);
    const r3 = await a3.register(ada.email);
    const open3 = formOf((await ada.page(link(r3))).html);
    const guesses = await Promise.all(Array.from({ length: 12 }, (_, i) => ada.answer(link(r3), "allow", { code: `BBBB-BBB${"ABCDEFGHJKMN"[i]}` })));
    const [tried] = await db.select().from(s.agentRegistration).where(eq(s.agentRegistration.id, r3.registration_id));
    check("12 guesses at once count as 5", tried.attempts === 5 && tried.status === "pending", [tried.attempts, guesses]);
    check("after that the right code is refused too", (await ada.post(link(r3), open3, "allow", { code: r3.claim.user_code })) === link(r3) && (await ada.page(link(r3))).html.includes("This link has run out"));
    check("the AI hears the code is dead", (await a3.poll(r3.claim_token)).json.error === "expired_token");
    const renewed = await a3.post("/agent/identity/claim", { claim_token: r3.claim_token, email: ada.email });
    check("and gets a new one", renewed.status === 200 && renewed.json.claim_attempt.user_code !== r3.claim.user_code, renewed.json);
    check("not with another email", (await a3.post("/agent/identity/claim", { claim_token: r3.claim_token, email: "x@example.com" })).json.error === "invalid_claim_token");
    check("the old link is dead", (await ada.page(link(r3))).html.includes("This link has run out"));
    check("the new one works", (await ada.answer(link(renewed.json), "allow", { code: renewed.json.claim_attempt.user_code })).includes("done=approved"));
    check("no new code once she answered", (await a3.post("/agent/identity/claim", { claim_token: r3.claim_token })).json.error === "claimed_or_in_flight");

    const r4 = await a3.register(ada.email);
    const { html: early } = await ada.page(link(r4));
    await later(r4.registration_id, 11);
    check("after 10 minutes the page says so", (await ada.page(link(r4))).html.includes("This link has run out"));
    const lateForm = await ada.post(link(r4), formOf(early), "allow", { code: r4.claim.user_code });
    check("a page left open can't allow it late", !lateForm.includes("approved"), lateForm);
    check("the AI hears it too", (await a3.poll(r4.claim_token)).json.error === "expired_token");
    await later(r4.registration_id, 60);
    check("after an hour the request is gone", (await a3.post("/agent/identity/claim", { claim_token: r4.claim_token })).json.error === "claim_expired");

    const r5 = await a3.register(ada.email);
    const no = await ada.answer(link(r5), "cancel", { code: "" });
    check("Cancel works with no code typed", no.includes("done=denied"), no);
    check("the AI hears no", (await a3.poll(r5.claim_token)).json.error === "access_denied");
    check("and can't ask again on the same request", (await a3.post("/agent/identity/claim", { claim_token: r5.claim_token })).status === 409);

    const r6 = await a3.register(ada.email);
    await ada.answer(link(r6), "allow", { code: r6.claim.user_code });
    await later(r6.registration_id, 50);
    check("an AI that stopped waiting collects it 50 minutes later", (await a3.poll(r6.claim_token)).status === 200);
    const r7 = await a3.register(ada.email);
    await ada.answer(link(r7), "allow", { code: r7.claim.user_code });
    await later(r7.registration_id, 61);
    check("but not after an hour", (await a3.poll(r7.claim_token)).json.error === "expired_token");
    const r8 = await a3.register(ada.email);
    await ada.answer(link(r8), "allow", { code: r8.claim.user_code, connection_id: pick.id });
    await db.update(s.connection).set({ deletedAt: new Date() }).where(eq(s.connection.id, pick.id));
    check("nor when the MCP URL was deleted in between", (await a3.poll(r8.claim_token)).json.error === "invalid_grant");

    console.log("\n# Another account");
    const eve = new Person(base, "eve@example.com");
    await eve.signIn();
    const a4 = agent(base);
    const r9 = await a4.register(ada.email);
    const mis = await eve.page(link(r9));
    check("the page says it is for another account", mis.html.includes("This is for another account") && !mis.html.includes("zq-agent-code"));
    const adaForm = formOf((await ada.page(link(r9))).html);
    const stolen = await eve.post(link(r9), adaForm, "allow", { code: r9.claim.user_code });
    const nope = await eve.post(link(r9), adaForm, "cancel", {});
    check("and she can neither allow nor cancel it", !stolen.includes("done=") && !nope.includes("done=") && (await a4.poll(r9.claim_token)).json.error === "authorization_pending", [stolen, nope]);
    const outForm = await stranger.post(link(r9), adaForm, "allow", { code: r9.claim.user_code });
    check("nor can someone signed out", !outForm.includes("done="), outForm);

    console.log("\n# Bad requests and limits");
    const a5 = agent(base);
    const err = async (b: unknown) => (await a5.post("/agent/identity", b)).json.error;
    check("anonymous, provider and unknown types are refused by name", (await err({ type: "anonymous" })) === "anonymous_not_enabled" && (await err({ type: "identity_assertion" })) === "issuer_not_enabled" && (await err({})) === "invalid_request" && (await err(null)) === "invalid_request");
    check("so is a bad email", (await err({ type: "service_auth", login_hint: "x" })) === "invalid_login_hint" && (await err({ type: "service_auth", login_hint: { $ne: 1 } })) === "invalid_login_hint");
    check("a made-up claim token", (await a5.poll("zq_claim_nope")).json.error === "invalid_grant" && (await a5.post("/oauth/token", new URLSearchParams({ grant_type: CLAIM }))).json.error === "invalid_grant");
    check("a made-up link", (await ada.page("/oauth/agent?request=nope")).html.includes("This link has run out") && (await ada.page("/oauth/agent")).status === 200);
    const a6 = agent(base);
    const many = await Promise.all(Array.from({ length: 22 }, () => a6.post("/agent/identity", { type: "service_auth", login_hint: "x@example.com" })));
    check("20 requests an hour per address, then 429", many.filter((m) => m.status === 200).length === 20 && many.filter((m) => m.status === 429).length === 2, many.map((m) => m.status));

    console.log("\n# A closed self-hosted install");
    self = await startCloud({ port: 3102, dbPort: 54352, inbox: false, extra: { ZEQQAT_EDITION: "self-hosted", ENABLED_AUTH_PROVIDERS: "password" }, onLog: (x) => (logs += x) });
    const sb = self.env.ZEQQAT_PUBLIC_URL;
    const sa = agent(sb);
    const setup = /Setup token: ([0-9a-f]{32})/.exec(logs)?.[1] ?? "";
    check("its log shows the setup token it made", !!setup, logs);
    const guide = await fetch(`${sb}/auth.md`);
    const guideText = await guide.text();
    check("its /auth.md uses its own address", guideText.includes(`${sb}/mcp`));
    check("and tells the AI about the setup token without giving it", guideText.includes("grep 'Setup token'") && !guideText.includes(setup) && guide.headers.get("cache-control") === "no-store");
    const s1 = await sa.register("owner@example.com");
    const boss = new Person(sb, "owner@example.com");
    const first = await boss.page(link(s1));
    check("nobody owns it yet: sent to the first-account form, and back", (first.location ?? "").startsWith("/signin?next=%2Foauth%2Fagent"), first.location);
    const up = (p: Person, token = setup) => p.fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json", "x-zeqqat-setup": token }, body: JSON.stringify({ name: "Owner", email: p.email, password: "correct horse battery" }) });
    check("no account without the right setup token", (await up(boss, "")).status === 403 && (await up(boss, "0".repeat(32))).status === 403);
    check("the owner's account", (await up(boss)).ok);
    check("then /auth.md stops mentioning it", !(await (await fetch(`${sb}/auth.md`)).text()).includes("Nobody owns this Zeqqat yet"));
    check("the owner allows it", (await boss.answer(link(s1), "allow", { code: s1.claim.user_code })).includes("done=approved"));
    const sg = (await sa.poll(s1.claim_token)).json;
    check("and it works", (await sa.mcp(sg.access_token)).status === 200, sg);
    const s2 = await sa.register("outsider@example.com");
    const outsider = new Person(sb, "outsider@example.com");
    const closed = await outsider.page(link(s2));
    check("a stranger's page only signs in, and promises no account", closed.html.includes("outsider@example.com") && !closed.html.includes("This makes your account"), closed.html);
    const refused = await up(outsider);
    check("and sign-up stays closed", refused.status === 403, refused.status);

    check("no code or token in the logs", secrets.every((x) => !logs.includes(x)) && !/zq_(claim|agent|req)_/.test(logs), /.*zq_(claim|agent|req)_.*/.exec(logs)?.[0]);
    check("no errors in the logs", !/error/i.test(logs), logs.split("\n").filter((l) => /error/i.test(l)).slice(0, 5).join("\n"));
  } finally {
    await closePool().catch(() => {});
    await self?.stop();
    await cloud.stop();
  }
  console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

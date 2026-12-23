// End to end: loops and the workflow engine under them. A real Postgres,
// the real OAuth and MCP handlers, and two stand-in apps on localhost: an
// Umami (its real catalog) and an OpenSEO (an MCP server). Two accounts:
// the owner of a loop, and a stranger who copies it.
//
// It covers what a loop has to get right:
//   1. an agent runs a lap over MCP, from the short prompt to the end
//   2. the numbers that reach the second app are the ones the first gave
//   3. a second lap does the same calls, and hears lap 1's lessons
//   4. failures: a broken step, an unclear answer, a restart, a refusal
//   5. a stranger's copy runs on their own apps and shows them nothing else
//
// Not part of `pnpm test`. Run it with
//   pnpm exec tsx tests/e2e/loops-flow.ts

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54347;
const UMAMI_PORT = 4561;
const SEO_PORT = 4562;
let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && extra !== undefined ? `\n      ${typeof extra === "string" ? extra : JSON.stringify(extra)}` : ""}`);
  if (!ok) failures++;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAGES: Record<string, { x: string; y: number }[]> = {
  "umami-owner": [{ x: "/", y: 412 }, { x: "/pricing", y: 96 }, { x: "/blog/first-post", y: 41 }],
  "umami-stranger": [{ x: "/shop", y: 7 }],
};
const VISITORS: Record<string, number> = { "umami-owner": 230, "umami-stranger": 5 };

async function bodyOf(req: IncomingMessage): Promise<string> {
  let s = "";
  for await (const c of req) s += c;
  return s;
}
const keyOf = (req: IncomingMessage) => String(req.headers.authorization ?? req.headers["x-umami-api-key"] ?? "").replace(/^Bearer /, "");

// What each app received, in order.
const umamiGot: { key: string; path: string; query: Record<string, string> }[] = [];
const seoGot: { key: string; tool: string; args: Record<string, unknown> }[] = [];
// How the next calls to a tool go: a status, or "hang" (never answers).
const plan: Record<string, (number | "hang" | "tool_error")[]> = {};
let onSeo: ((tool: string) => void) | null = null;

function fakeUmami() {
  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const key = keyOf(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    umamiGot.push({ key, path: url.pathname, query: Object.fromEntries(url.searchParams) });
    if (!(key in PAGES)) return send(401, { message: "Unauthorized" });
    const next = plan.umami?.shift();
    if (typeof next === "number") return send(next, { message: "busy" });
    if (url.pathname.endsWith("/metrics")) return send(200, PAGES[key]);
    if (url.pathname.endsWith("/stats")) return send(200, { pageviews: 549, visitors: VISITORS[key], visits: 300, bounces: 10, totaltime: 1000 });
    return send(404, { message: "Not found" });
  }).listen(UMAMI_PORT);
}

const SEO_TOOLS = [
  { name: "inspect_urls", description: "Check pages in Google.", inputSchema: { type: "object", properties: { urls: { type: "array" } }, required: ["urls"] }, annotations: { readOnlyHint: true } },
  { name: "get_job", description: "A job's state.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "add_note", description: "Add a note to the project.", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } },
  { name: "publish_note", description: "Publish a note.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "remove_note", description: "Delete a note.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] }, annotations: { destructiveHint: true } },
  // As OpenSEO has them: every save says it is destructive.
  { name: "list_reports", description: "Saved reports.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "save_report", description: "Save a report, or replace one by its id.", inputSchema: { type: "object", properties: { title: { type: "string" }, html: { type: "string" }, reportId: { type: "string" }, password: { type: "string" } }, required: ["title", "html"] }, annotations: { destructiveHint: true } },
  { name: "delete_report", description: "Delete a report.", inputSchema: { type: "object", properties: { reportId: { type: "string" } }, required: ["reportId"] }, annotations: { destructiveHint: true } },
];
const reports: { id: string; title: string; html: string }[] = [];
let notes = 0;
let jobAsks = 0;

function saveReport(a: { title: string; html: string; reportId?: string }) {
  const old = reports.find((r) => r.id === a.reportId);
  if (old) Object.assign(old, { title: a.title, html: a.html });
  else reports.push({ id: `report_${reports.length + 1}`, title: a.title, html: a.html });
  return { reportId: old?.id ?? reports.at(-1)!.id, replaced: !!old };
}

function fakeSeo() {
  return createServer(async (req, res) => {
    const msg = JSON.parse((await bodyOf(req)) || "{}");
    const send = (result: unknown, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(status === 200 ? { jsonrpc: "2.0", id: msg.id, result } : { error: "down" }));
    };
    if (msg.method === "initialize") return send({ protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "seo", version: "1" } });
    if (msg.method !== "tools/call") return send({});
    const { name, arguments: args } = msg.params;
    seoGot.push({ key: keyOf(req), tool: name, args });
    onSeo?.(name);
    const next = plan[name]?.shift();
    if (next === "hang") return;
    if (next === "tool_error") return send({ isError: true, content: [{ type: "text", text: "This note can't be published: the title is too long." }] });
    if (typeof next === "number") return send(null, next);
    const out =
      name === "inspect_urls" ? { results: (args.urls as string[]).map((url, i) => ({ url, indexed: i > 0 })) }
      : name === "get_job" ? { status: ++jobAsks >= 2 ? "done" : "working" }
      : name === "add_note" ? { id: `note_${++notes}` }
      : name === "list_reports" ? { reports: reports.map(({ id, title }) => ({ id, title })) }
      : name === "save_report" ? saveReport(args as { title: string; html: string; reportId?: string })
      : { ok: true };
    return send({ structuredContent: out, content: [] });
  }).listen(SEO_PORT);
}

// The loop both accounts run: Umami's top pages go to OpenSEO, as links to
// check and as a note, with no AI in between.
const LOOP = {
  trigger: { type: "interval", every: "Every Monday 9:00" },
  vars: { website_id: { value: "site-owner-1", about: "Your website's id in Umami" }, site_url: { value: "https://owner.example", about: "Your site's address" } },
  steps: [
    {
      id: "send",
      title: "Send top pages to OpenSEO",
      type: "workflow",
      steps: [
        { id: "pages", calls: "umami.getWebsiteMetrics", inputs: { websiteId: "{{vars.website_id}}", startAt: "{{daysAgoMs 7}}", endAt: "{{nowMs}}", type: "path", limit: 10 }, outputs: { rows: "$" } },
        { id: "indexed", calls: "openseo.inspect_urls", inputs: { urls: { $each: "{{steps.send.pages.rows}}", $as: "{{vars.site_url}}{{item.x}}" } }, outputs: { results: "results" } },
        { id: "note", calls: "openseo.add_note", inputs: { text: { $text: ["Top pages, week to {{today}}:\n", { $each: "{{steps.send.pages.rows}}", $as: "{{item.x}}: {{item.y}} views", $join: "\n" }] } }, outputs: { id: "id" } },
      ],
    },
    { id: "think", title: "Pick what to fix", type: "ai", instructions: "Look at the pages Google hasn't indexed and pick one." },
  ],
  kpi: { name: "Visitors, last 7 days", unit: "visitors", aim: "up", read: { calls: "umami.getWebsiteStats", inputs: { websiteId: "{{vars.website_id}}", startAt: "{{daysAgoMs 7}}", endAt: "{{nowMs}}" }, value: "visitors" } },
};

// The child process: runs one workflow step, and is killed halfway.
async function child() {
  const { ctx, args } = JSON.parse(process.env.LOOPS_CHILD!);
  const { toolLoop } = await import("../../lib/loops/runtime");
  await toolLoop(ctx, args);
}

async function main() {
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-loops-pg-"));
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
  const servers = [fakeUmami(), fakeSeo()];
  let closePool = async () => {};
  try {
    const { db } = await import("../../db");
    closePool = async () => (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
    const schema = await import("../../db/schema");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
    const { and, desc, eq } = await import("drizzle-orm");
    const { auth } = await import("../../lib/auth");
    const { syncOfficialCatalog } = await import("../../lib/official-catalog");
    const { importSpec } = await import("../../lib/catalog-import");
    const { mcpKinds, mcpToolsToOpenApi } = await import("../../lib/mcp-proxy");
    const { encryptCredential } = await import("../../lib/crypto");
    const { newId } = await import("../../lib/id");
    const { makeFirstMcpUrl, fixedMcpUrl } = await import("../../lib/fixed-mcp");
    const { registerClient } = await import("../../lib/oauth-register");
    const { getClientByClientId, createAuthorizationCode, exchangeAuthorizationCode } = await import("../../lib/oauth");
    const { pkceS256 } = await import("../../lib/oauth-crypto");
    const { resolveBearerToken } = await import("../../lib/mcp-auth");
    const { runPrompt } = await import("../../lib/loops/runtime");
    const { setLoopVisibility, getLoopBySlug } = await import("../../lib/loops/store");
    const { driveDueRuns } = await import("../../lib/workflows/engine");
    const endpoint = await import("../../app/mcp/route");

    const authCtx = await auth.$context;
    const redirect = "https://claude.ai/api/mcp/auth_callback";
    const reg = await registerClient({ client_name: "Claude", redirect_uris: [redirect] });
    const client = (await getClientByClientId(reg.client_id))!;

    // A person with their own workspace, MCP URL and signed-in agent.
    async function person(name: string, email: string) {
      const user = await authCtx.internalAdapter.createUser({ name, email, emailVerified: true }, { method: "admin" });
      const conn = (await makeFirstMcpUrl(user.id))!;
      const verifier = randomBytes(32).toString("base64url");
      const code = await createAuthorizationCode({ oauthClientId: client.id, userId: user.id, workspaceId: conn.workspaceId, connectionId: conn.id, redirectUri: redirect, codeChallenge: pkceS256(verifier), scope: "mcp" });
      const t = await exchangeAuthorizationCode({ code, clientId: reg.client_id, redirectUri: redirect, codeVerifier: verifier, resource: fixedMcpUrl() });
      const ctx = (await resolveBearerToken(new Request("http://x", { headers: { authorization: `Bearer ${t.access_token}` } }), { connectionId: conn.id, workspaceId: conn.workspaceId }))!;
      return { user, conn, token: t.access_token as string, ctx };
    }
    const owner = await person("Owner Person", "owner@example.com");
    const stranger = await person("Stranger Person", "stranger@example.com");

    await syncOfficialCatalog();
    const [umami] = await db.select().from(schema.integration).where(eq(schema.integration.slug, "umami")).limit(1);
    const seo = await db.transaction((tx) =>
      importSpec(tx, {
        organizationId: umami.organizationId,
        orgSlug: "zeqqat",
        integrationSlug: "openseo",
        integrationName: "OpenSEO",
        official: false,
        rawSpec: JSON.stringify(mcpToolsToOpenApi(SEO_TOOLS, { title: "OpenSEO", version: "1.0.0", mcpPath: "/mcp" })),
        sourceUrl: "https://seo.example.com/mcp",
        release: "1.0.0",
        kinds: mcpKinds(SEO_TOOLS),
        nameFrom: "operationId",
      }),
    );
    // As lib/mcp-app-save.ts leaves an app added by its MCP link.
    await db.update(schema.integration).set({ mcpPath: "/mcp" }).where(eq(schema.integration.id, seo.integrationId));
    async function connect(who: typeof owner, integrationId: string, alias: string, port: number, key: string) {
      const id = newId();
      await db.insert(schema.instance).values({ id, organizationId: who.ctx.organizationId, integrationId, alias, baseUrl: `http://localhost:${port}${port === UMAMI_PORT ? "/api" : ""}`, credential: encryptCredential(key), lastStatus: "ok" });
      await db.insert(schema.workspaceInstance).values({ workspaceId: who.ctx.workspaceId, instanceId: id });
      await db.insert(schema.connectionGrant).values({ id: newId(), connectionId: who.conn.id, instanceId: id });
      return id;
    }
    await connect(owner, umami.id, "owner_stats", UMAMI_PORT, "umami-owner");
    const ownerSeo = await connect(owner, seo.integrationId, "owner_seo", SEO_PORT, "seo-owner");

    let rpc = 0;
    type Result = { isError?: boolean; content: { text: string }[]; structuredContent?: { result: any } };
    async function call(who: typeof owner, name: string, args: Record<string, unknown>): Promise<Result & { text: string; data: any }> {
      const res = await endpoint.POST(
        new Request("http://localhost:3000/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${who.token}` },
          body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method: "tools/call", params: { name, arguments: args } }),
        }),
      );
      // Sent as an event stream when a notification goes along with it.
      const raw = await res.text();
      const messages = raw.startsWith("{") ? [JSON.parse(raw)] : raw.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
      const r = messages.find((m) => m.result).result as Result;
      return { ...r, text: r.content.slice(1).map((c) => c.text).join("\n"), data: r.structuredContent?.result };
    }
    const loopTool = (who: typeof owner, args: Record<string, unknown>) => call(who, "zeqqat_loop", args);
    const reset = () => {
      umamiGot.length = 0;
      seoGot.length = 0;
    };

    // ----- 1. Making a loop, and running it from the short prompt -----
    const guide = await loopTool(owner, { action: "guide" });
    check("guide explains the format", !guide.isError && guide.text.includes("$each"));
    const bad = await loopTool(owner, { action: "save", name: "Broken", kind: "growth", definition: { steps: [{ title: "x", type: "workflow", steps: [{ id: "a", calls: "umami.getWebsiteStats", inputs: { websiteId: "{{vars.nope}}" } }] }], kpi: { name: "K", aim: "up" } } });
    check("a loop with a mistake isn't saved, and the mistake is named", !!bad.isError && bad.text.includes('vars has no "nope"'), bad.text);
    const saved = await loopTool(owner, { action: "save", name: "Weekly page check", kind: "growth", description: "Sends top pages to OpenSEO.", definition: LOOP, model: "Test AI" });
    check("save makes the loop", !saved.isError && saved.data.problems.length === 0 && saved.data.missingApps.length === 0, saved.text);
    const prompt = runPrompt("Weekly page check", owner.ctx.organizationSlug, "weekly_page_check");
    check("the prompt is one short line", prompt.length < 120 && saved.data.prompt === prompt, prompt);
    const link = /https?:\S+/.exec(prompt)![0];

    reset();
    const ask = await loopTool(owner, { action: "open", loop: link });
    check("before the first lap the user is asked about what it changes", !ask.isError && ask.data.started === false && ask.text.includes("add_note (create) in OpenSEO"), ask.text);
    check("and nothing was sent", seoGot.length === 0 && umamiGot.length === 0);
    const open1 = await loopTool(owner, { action: "open", loop: link, ok: true });
    const lap1 = open1.data?.lap;
    check("open starts lap 1", !open1.isError && lap1?.number === 1, open1.text);
    const early = await loopTool(owner, { action: "finish", lap: lap1.id, summary: "Done." });
    check("a lap can't be called done before its workflow ran", !!early.isError && early.text.includes("hasn't run"), early.text);

    // ----- 2. The right data moves from app to app -----
    const [s1, s1b] = await Promise.all([loopTool(owner, { action: "step", lap: lap1.id, step: "send" }), loopTool(owner, { action: "step", lap: lap1.id, step: "send" })]);
    check("the workflow runs to the end", !s1.isError && s1.data.status === "done", s1.text);
    check("two calls at once run it once", !s1b.isError && seoGot.filter((g) => g.tool === "add_note").length === 1, seoGot);
    const asked = umamiGot.find((g) => g.path.endsWith("/metrics"))!;
    const direct = await call(owner, "zeqqat_read", { name: "getWebsiteMetrics", instance: "owner_stats", inputs: { websiteId: "site-owner-1", startAt: Number(asked.query.startAt), endAt: Number(asked.query.endAt), type: "path", limit: 10 }, reason: "Compare the numbers" });
    const inspect = seoGot.find((g) => g.tool === "inspect_urls")!;
    const note = seoGot.find((g) => g.tool === "add_note")!;
    check("the pages OpenSEO got are the ones Umami gives when asked directly", JSON.stringify(inspect.args.urls) === JSON.stringify(direct.data.map((p: { x: string }) => `https://owner.example${p.x}`)), { inspect, direct: direct.data });
    check("and so are the numbers in the note", direct.data.every((p: { x: string; y: number }) => String(note.args.text).includes(`${p.x}: ${p.y} views`)), note.args.text as string);
    check("it asked for exactly 7 days", Number(asked.query.endAt) - Number(asked.query.startAt) === 7 * 86_400_000, asked.query);
    const twice = await loopTool(owner, { action: "step", lap: lap1.id, step: "send" });
    check("a finished workflow isn't run again by accident", !!twice.isError && seoGot.filter((g) => g.tool === "add_note").length === 1);
    const twice2 = await loopTool(owner, { action: "step", lap: lap1.id, step: "send", again: true });
    check("even on purpose, the user is asked first", !!twice2.isError && twice2.text.includes("Ask the user") && seoGot.filter((g) => g.tool === "add_note").length === 1);

    const fin1 = await loopTool(owner, { action: "finish", lap: lap1.id, summary: "Checked three pages.", model: "Test AI", lessons: [{ title: "The home page is never indexed", note: "Check its canonical first." }] });
    check("finish closes lap 1 with the KPI Zeqqat read itself", !fin1.isError && fin1.data.kpi.value === 230 && fin1.data.kpi.source === "zeqqat", fin1.text);
    const calls1 = (await db.select().from(schema.callLog).where(eq(schema.callLog.loopLapId, lap1.id))).map((r) => r.toolName);
    check("every call of the lap is in Activity", ["get_website_metrics", "inspect_urls", "add_note", "get_website_stats"].every((t) => calls1.some((c) => c.endsWith(t))), calls1);

    // ----- 3. Lap 2 repeats it, knowing lap 1's lesson -----
    const seq = () => [...umamiGot.map((g) => `${g.path}?${g.query.type ?? ""}`), ...seoGot.map((g) => g.tool)].join(" ");
    reset();
    VISITORS["umami-owner"] = 260;
    const open2 = await loopTool(owner, { action: "open", loop: link });
    check("lap 2 starts without asking again", open2.data?.lap?.number === 2, open2.text);
    check("and carries lap 1's lesson and result", open2.text.includes("Check its canonical first.") && open2.text.includes("Checked three pages."), open2.text);
    const s2 = await loopTool(owner, { action: "step", lap: open2.data.lap.id, step: "send" });
    check("the same calls in the same order", !s2.isError && seq() === "/api/websites/site-owner-1/metrics?path inspect_urls add_note", seq());
    const fin2 = await loopTool(owner, { action: "finish", lap: open2.data.lap.id, summary: "Again.", model: "Test AI" });
    check("the KPI is compared with lap 1", fin2.data?.kpi.value === 260 && fin2.data.kpi.verdict === "better", fin2.text);

    // ----- 4. Failures -----
    // One loop per case, each a workflow of its own.
    let n = 0;
    async function lapOf(steps: unknown[], more: Record<string, unknown> = {}) {
      const name = `Case ${++n}`;
      const s = await loopTool(owner, { action: "save", name, kind: "growth", definition: { trigger: { type: "manual" }, steps: [{ id: "w", title: "Work", type: "workflow", steps, ...more }], kpi: { name: "K", aim: "up" }, pauseAfterBadLaps: 10 } });
      if (s.isError) throw new Error(s.text);
      const o = await loopTool(owner, { action: "open", loop: `case_${n}`, ok: true });
      if (!o.data?.lap) throw new Error(o.text);
      reset();
      return { lap: o.data.lap.id as string, loop: `case_${n}`, step: (extra: Record<string, unknown> = {}) => loopTool(owner, { action: "step", lap: o.data.lap.id, step: "w", ...extra }) };
    }
    const sent = (tool: string) => seoGot.filter((g) => g.tool === tool).length;
    const ADD = { id: "add", calls: "openseo.add_note", inputs: { text: "hi" }, outputs: { id: "id" } };
    const PUBLISH = { id: "publish", calls: "openseo.publish_note", inputs: { id: "{{steps.w.add.id}}" } };

    plan.umami = [503, 503];
    const flaky = await lapOf([{ id: "stats", calls: "umami.getWebsiteStats", inputs: { websiteId: "s", startAt: 1, endAt: 2 }, outputs: { v: "visitors" } }]);
    const rf = await flaky.step();
    check("a read that is down for a moment is tried again", !rf.isError && umamiGot.length === 3, rf.text);

    plan.publish_note = ["tool_error"];
    const broken = await lapOf([ADD, PUBLISH]);
    const rb = await broken.step();
    check("a broken step stops the workflow and says why", !!rb.isError && rb.text.includes("title is too long"), rb.text);
    check("and says what was done", rb.text.includes("1. add: openseo.add_note") && /1\. add.*Done/.test(rb.text) && /2\. publish.*Failed/.test(rb.text) && rb.text.includes("still there: add"), rb.text);
    const rb2 = await broken.step();
    check("trying again goes on from the broken step", !rb2.isError && sent("add_note") === 1 && sent("publish_note") === 2, seoGot);

    plan.publish_note = ["tool_error"];
    const undoNo = await lapOf([{ ...ADD, compensate: { calls: "openseo.remove_note", inputs: { id: "{{steps.w.add.id}}" } } }, PUBLISH]);
    const ru = await undoNo.step();
    check("an undo the MCP URL doesn't allow is refused, and said", ru.text.includes("NOT undone") && sent("remove_note") === 0, ru.text);
    await db.update(schema.connectionGrant).set({ allowDelete: true }).where(eq(schema.connectionGrant.instanceId, ownerSeo));
    plan.publish_note = ["tool_error"];
    const undoYes = await lapOf([{ ...ADD, compensate: { calls: "openseo.remove_note", inputs: { id: "{{steps.w.add.id}}" } } }, PUBLISH]);
    const ru2 = await undoYes.step();
    check("an allowed undo runs, with the right id", ru2.text.includes("then undone") && seoGot.find((g) => g.tool === "remove_note")?.args.id === `note_${notes}`, ru2.text);
    await db.update(schema.connectionGrant).set({ allowDelete: false }).where(eq(schema.connectionGrant.instanceId, ownerSeo));

    plan.add_note = [500];
    const unclear = await lapOf([ADD, PUBLISH]);
    const r5 = await unclear.step();
    check("a write that got no clear answer isn't sent again", !!r5.isError && r5.text.includes("may or may not") && sent("add_note") === 1, r5.text);
    await unclear.step();
    check("not even when asked again", sent("add_note") === 1);
    const r5b = await unclear.step({ unsure: "sent", result: { id: "note_found" } });
    check("told it went through, it goes on with the output given", !r5b.isError && sent("add_note") === 1 && seoGot.at(-1)?.args.id === "note_found", r5b.text);
    plan.add_note = [502];
    const unclear2 = await lapOf([ADD]);
    await unclear2.step();
    const r6 = await unclear2.step({ unsure: "not_sent" });
    check("told it didn't, it sends once more", !r6.isError && sent("add_note") === 2, r6.text);

    const refused = await lapOf([{ id: "stats", calls: "umami.getWebsiteStats", inputs: { websiteId: "s", startAt: 1, endAt: 2 }, outputs: { v: "visitors" } }, ADD]);
    await db.update(schema.connectionGrant).set({ allowCreate: false }).where(eq(schema.connectionGrant.instanceId, ownerSeo));
    const rr = await refused.step();
    check("a write the policy refuses is never sent", !!rr.isError && rr.text.includes("isn't allowed through this MCP URL") && seoGot.length === 0, rr.text);
    const blocked = await db.select().from(schema.callLog).where(and(eq(schema.callLog.loopLapId, refused.lap), eq(schema.callLog.outcome, "blocked")));
    check("and shows as blocked in Activity", blocked.length === 1);
    await db.update(schema.connectionGrant).set({ allowCreate: true }).where(eq(schema.connectionGrant.instanceId, ownerSeo));

    const cond = await lapOf([
      { id: "stats", calls: "umami.getWebsiteStats", inputs: { websiteId: "s", startAt: 1, endAt: 2 }, outputs: { v: "visitors" } },
      { ...ADD, if: "steps.w.stats.v < 100" },
      { id: "job", calls: "openseo.get_job", poll: { until: 'result.status == "done"', every_s: 5, for_s: 60 } },
      { id: "ask", calls: "openseo.add_note", inputs: { text: "{{steps.w.stats.v}} visitors" }, requires_approval: true },
    ]);
    const rc = await cond.step();
    check("a step whose condition isn't true is skipped, a poll waits", sent("add_note") === 0 && sent("get_job") === 2 && /2\. add.*Skipped/.test(rc.text), rc.text);
    check("requires_approval stops and shows what would be sent", rc.data?.status === "needs_ok" && rc.text.includes("260 visitors"), rc.text);
    const rc2 = await cond.step({ ok: true });
    check("a yes lets it go on", !rc2.isError && sent("add_note") === 1, rc2.text);

    // A restart in the middle: a second server process runs the step and is
    // killed while the app is still answering.
    async function killedDuring(l: Awaited<ReturnType<typeof lapOf>>, tool: string) {
      const arrived = new Promise<void>((res) => {
        onSeo = (t) => {
          if (t === tool) res();
        };
      });
      const proc = spawn("pnpm", ["exec", "tsx", __filename], { env: { ...process.env, LOOPS_CHILD: JSON.stringify({ ctx: { ...owner.ctx, reason: "t" }, args: { action: "step", lap: l.lap, step: "w" } }) }, stdio: "ignore", detached: true });
      await arrived;
      onSeo = null;
      process.kill(-proc.pid!, "SIGKILL");
      await sleep(300);
      const [run] = await db.select().from(schema.workflowRun).where(eq(schema.workflowRun.lapId, l.lap)).orderBy(desc(schema.workflowRun.startedAt));
      check(`killed during ${tool}: the run is kept as running`, run.status === "running" && !!run.lockedUntil, run.status);
      check("nobody takes it over while its lock holds", (await driveDueRuns()) === 0);
      // Let the lock run out, as it does 45 seconds after a crash.
      await db.update(schema.workflowRun).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(schema.workflowRun.id, run.id));
      check("the next server picks it up by itself", (await driveDueRuns()) === 1);
      for (let i = 0; i < 40; i++) {
        const [now] = await db.select().from(schema.workflowRun).where(eq(schema.workflowRun.id, run.id));
        if (now.status !== "running") return now;
        await sleep(100);
      }
      return run;
    }
    plan.inspect_urls = ["hang"];
    const cut1 = await lapOf([ADD, { id: "look", calls: "openseo.inspect_urls", inputs: { urls: ["https://a.example"] }, outputs: { r: "results" } }, PUBLISH]);
    const k1 = await killedDuring(cut1, "inspect_urls");
    check("a restart during a read: the run finishes, no write is repeated", k1.status === "done" && sent("add_note") === 1 && sent("inspect_urls") === 2 && sent("publish_note") === 1, { status: k1.status, seoGot });
    plan.add_note = ["hang"];
    const cut2 = await lapOf([ADD, PUBLISH]);
    const k2 = await killedDuring(cut2, "add_note");
    check("a restart during a write: it stops as unclear and isn't sent again", k2.status === "unsure" && sent("add_note") === 1 && sent("publish_note") === 0, { status: k2.status, seoGot });

    const gone = await lapOf([{ id: "job", calls: "openseo.get_job", poll: { until: 'result.status == "never"', every_s: 5, for_s: 60 } }, ADD]);
    const pending = gone.step();
    await sleep(1500);
    await db.update(schema.oauthGrant).set({ revokedAt: new Date() }).where(eq(schema.oauthGrant.id, owner.ctx.grantId!));
    await pending;
    const [g] = await db.select().from(schema.workflowRun).where(eq(schema.workflowRun.lapId, gone.lap));
    check("an agent that was disconnected can't go on through its run", g.status === "failed" && (g.error ?? "").includes("disconnected") && sent("add_note") === 0, g.error);
    await db.update(schema.oauthGrant).set({ revokedAt: null }).where(eq(schema.oauthGrant.id, owner.ctx.grantId!));

    const stop = await lapOf([{ id: "job", calls: "openseo.get_job", poll: { until: 'result.status == "never"', every_s: 5, for_s: 60 } }, ADD]);
    const running = stop.step();
    await sleep(1000);
    const fs = await loopTool(owner, { action: "finish", lap: stop.lap, status: "stopped", summary: "The user said stop." });
    await running;
    check("finishing as stopped halts a running workflow", !fs.isError && sent("add_note") === 0, fs.text);

    // Fixing a loop while its lap is open moves the lap to the new version.
    const fix = await lapOf([{ id: "x", calls: "openseo.inspect_urls", inputs: {} }]);
    const x1 = await fix.step();
    await loopTool(owner, { action: "save", loop: fix.loop, whatChanged: "Added the link.", definition: { trigger: { type: "manual" }, steps: [{ id: "w", title: "Work", type: "workflow", steps: [{ id: "x", calls: "openseo.inspect_urls", inputs: { urls: ["https://a.example"] } }] }], kpi: { name: "K", aim: "up" } } });
    const x2 = await loopTool(owner, { action: "open", loop: fix.loop });
    const x3 = await fix.step();
    check("a loop fixed mid-lap goes on in the same lap", !!x1.isError && x2.data?.lap.id === fix.lap && x2.data.lap.version === 2 && !x3.isError, x3.text);

    // ----- Saving into an app, and the log of it -----
    const { applyPresetKinds } = await import("../../lib/catalog-owner");
    const { lapChanges } = await import("../../lib/loops/changes");
    const kindIs = async (name: string) => (await db.select({ kind: schema.apiEndpoint.kind }).from(schema.apiEndpoint).where(and(eq(schema.apiEndpoint.integrationId, seo.integrationId), eq(schema.apiEndpoint.name, name))))[0].kind;
    const was = await kindIs("save_report");
    const corrected = await applyPresetKinds();
    check("an app connected earlier: its save tool goes from delete to edit", was === "delete" && corrected === 1 && (await kindIs("save_report")) === "edit");
    check("its delete tool stays a delete, and a second start changes nothing", (await kindIs("delete_report")) === "delete" && (await applyPresetKinds()) === 0);

    const TITLE = "Top pages (test)";
    const html = { $text: ["<html><body><ul>", { $each: "{{steps.w.pages.rows}}", $as: "<li>{{item.x}}: {{item.y}}</li>", $join: "" }, "</ul></body></html>"] };
    const SAVE = [
      { id: "pages", calls: "umami.getWebsiteMetrics", inputs: { websiteId: "site-owner-1", startAt: "{{daysAgoMs 7}}", endAt: "{{nowMs}}", type: "path", limit: 10 }, outputs: { rows: "$" } },
      { id: "find", calls: "openseo.list_reports", inputs: {}, outputs: { reports: "reports", titles: "reports.*.title" } },
      { id: "add", calls: "openseo.save_report", if: `!steps.w.find.titles contains "${TITLE}"`, inputs: { title: TITLE, html, password: "hunter2-hunter2" }, outputs: { id: "reportId" } },
      { id: "renew", calls: "openseo.save_report", if: `steps.w.find.titles contains "${TITLE}"`, inputs: { title: TITLE, html, reportId: { $each: "{{steps.w.find.reports}}", $as: "{{item.id}}", $where: `item.title == "${TITLE}"`, $max: 1, $join: "" } }, outputs: { id: "reportId" } },
    ];
    const saver = await lapOf(SAVE);
    await db.update(schema.connectionGrant).set({ allowEdit: false }).where(eq(schema.connectionGrant.instanceId, ownerSeo));
    const w0 = await saver.step();
    check("where edits are blocked, a save is still refused", !!w0.isError && w0.text.includes("isn't allowed through this MCP URL") && reports.length === 0, w0.text);
    await db.update(schema.connectionGrant).set({ allowEdit: true }).where(eq(schema.connectionGrant.instanceId, ownerSeo));
    const w1 = await saver.step();
    const list = direct.data.map((p: { x: string; y: number }) => `<li>${p.x}: ${p.y}</li>`).join("");
    check("where edits are allowed, Umami's numbers are saved in the app", !w1.isError && reports.length === 1 && reports[0].html.includes(list), [w1.text, reports]);
    const f1 = await loopTool(owner, { action: "finish", lap: saver.lap, summary: "Saved it." });
    check("the end of the lap says what it changed, and what was blocked", f1.data?.changed?.length === 2 && f1.data.changed[0].includes("blocked, not sent") && f1.data.changed[1].includes(`save_report in OpenSEO "owner_seo" (title: ${TITLE}`) && f1.data.changed[1].endsWith("done"), f1.text);
    const o2 = await loopTool(owner, { action: "open", loop: saver.loop });
    const w2 = await loopTool(owner, { action: "step", lap: o2.data?.lap?.id, step: "w" });
    check("a second lap renews the same report, it doesn't save another", !w2.isError && reports.length === 1 && seoGot.filter((g) => g.tool === "save_report").at(-1)?.args.reportId === "report_1", [w2.text, reports]);
    const log = (await lapChanges([saver.lap], [owner.ctx.workspaceId])).get(saver.lap) ?? [];
    check("the log keeps what was sent and what came back, without the password", log.length === 2 && JSON.stringify(log[1].sent).includes("/pricing") && JSON.stringify(log[1].got).includes("report_1") && !JSON.stringify(log).includes("hunter2"), log);
    check("and nobody outside the workspace gets it", (await lapChanges([saver.lap], [stranger.ctx.workspaceId])).size === 0);
    const v1 = await loopTool(owner, { action: "view", loop: saver.loop });
    check("asked later, the loop tells what each lap changed", v1.text.includes("changed: save_report in OpenSEO"), v1.text);

    // ----- 5. Sharing -----
    const slug = owner.ctx.organizationSlug;
    const no = await loopTool(stranger, { action: "open", loop: link });
    check("a private loop's link opens nothing for a stranger", !!no.isError && !no.text.includes("Umami"), no.text);
    const src = (await getLoopBySlug(slug, "weekly_page_check"))!;
    await setLoopVisibility(src.id, "public");
    const seen: string[] = [];
    const as = async (args: Record<string, unknown>) => {
      const r = await loopTool(stranger, args);
      seen.push(JSON.stringify(r));
      return r;
    };
    await as({ action: "view", loop: link });
    const c1 = await as({ action: "open", loop: link });
    check("the stranger gets a copy, told which apps and values it needs", c1.data?.started === false && c1.data.missingApps.length === 2 && c1.data.valuesNeeded.length === 2, c1.text);
    await connect(stranger, umami.id, "my_umami", UMAMI_PORT, "umami-stranger");
    await connect(stranger, seo.integrationId, "my_seo", SEO_PORT, "seo-stranger");
    const copy = `@${stranger.ctx.organizationSlug}/weekly_page_check`;
    await as({ action: "save", loop: copy, vars: { website_id: "site-stranger-9", site_url: "https://stranger.example" } });
    reset();
    const c2 = await as({ action: "open", loop: link });
    check("and is asked about its changes too: the owner's yes isn't theirs", c2.data?.started === false && c2.text.includes('on "my_seo"'), c2.text);
    const c3 = await as({ action: "open", loop: link, ok: true });
    const c4 = await as({ action: "step", lap: c3.data?.lap.id, step: "send" });
    const c5 = await as({ action: "finish", lap: c3.data?.lap.id, summary: "My first lap.", model: "Test AI" });
    check("their lap 1 runs to the end", c3.data?.lap.number === 1 && !c4.isError && c5.data?.kpi.value === 5, [c3.text, c4.text, c5.text].join("\n"));
    check("on their own apps only", umamiGot.length === 2 && umamiGot.every((g) => g.key === "umami-stranger" && g.path.includes("site-stranger-9")) && seoGot.every((g) => g.key === "seo-stranger"), { umamiGot, seoGot });
    check("with their own pages", JSON.stringify(seoGot[0]?.args.urls) === '["https://stranger.example/shop"]', seoGot[0]);
    const leaks = ["owner_stats", "owner_seo", "site-owner-1", "owner.example", "Check its canonical", "Checked three pages", "/pricing", "umami-owner"].filter((x) => seen.join("\n").includes(x));
    check("nothing of the owner's shows: no instances, values, laps or lessons", leaks.length === 0, leaks);
    const mine = await loopTool(stranger, { action: "step", lap: lap1.id, step: "send" });
    check("they can't touch the owner's laps", !!mine.isError && mine.text.includes("No lap"));
    check("the owner's loop shows one copy and keeps its laps", (await getLoopBySlug(slug, "weekly_page_check"))!.copyCount === 1 && (await getLoopBySlug(slug, "weekly_page_check"))!.lapCount === 2);

    // An agent whose tool list is older than zeqqat_loop.
    const via = await call(owner, "zeqqat_read", { name: "zeqqat_loop", instance: "owner_stats", inputs: { action: "list" }, reason: "Look at my loops" });
    check("an agent with an old tool list reaches loops through zeqqat_read", !via.isError && via.text.includes("weekly_page_check"), via.text);
  } finally {
    await closePool();
    servers.forEach((s) => {
      s.closeAllConnections();
      s.close();
    });
    await pg.stop();
  }
  console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
  process.exit(failures ? 1 : 0);
}

(process.env.LOOPS_CHILD ? child() : main()).catch((e) => {
  console.error(e);
  process.exit(1);
});

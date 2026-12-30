import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CONNECT_HINTS, MCP_PRESETS } from "../../lib/app-presets";
import { buildRequest, staysOnInstance } from "../../lib/executor";
import { convertOpenApi, KINDS, type KindMap } from "../../lib/importer/openapi";
import { applyRules, explainError, rulesFor } from "../../lib/integration-rules";
import { serverHeaders } from "../../lib/mcp-proxy";
import { allowedExtraOrigin, OAUTH_APPS } from "../../lib/oauth-apps";

// Coolify, Openship, GitHub, Google Analytics, Search Console, OpenRouter and Vercel AI Gateway, bundled under
// catalog/<slug>/ like Dokploy and Umami (lib/official-catalog.ts).
function load(slug: string) {
  const dir = join(__dirname, "../../catalog", slug);
  const rawSpec = readFileSync(join(dir, "openapi.json"), "utf8");
  const spec = JSON.parse(rawSpec);
  const kindsFile = JSON.parse(readFileSync(join(dir, "kinds.json"), "utf8")) as { specSha256: string; kinds: KindMap };
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  const { endpoints, warnings } = convertOpenApi(spec, { orgSlug: "zeqqat", integrationSlug: slug, kinds: kindsFile.kinds, nameFrom: manifest.nameFrom });
  return { rawSpec, spec, kindsFile, manifest, endpoints, warnings, byName: new Map(endpoints.map((e) => [e.name, e])) };
}

const count = (spec: { paths: Record<string, object> }) =>
  Object.values(spec.paths).reduce(
    (n: number, item) => n + Object.keys(item).filter((k) => ["get", "post", "put", "patch", "delete"].includes(k)).length,
    0,
  );

describe.each(["coolify", "openship", "github", "google_analytics", "search_console", "openrouter", "vercel_ai_gateway", "zeqqat_studio", "monid", "treg", "youtube"])("bundled %s catalog", (slug) => {
  const c = load(slug);

  it("imports every operation with no document-level warnings", () => {
    expect(c.endpoints).toHaveLength(count(c.spec));
    expect(c.warnings).toEqual([]);
  });

  it("keeps the kind map in step with the spec: every endpoint classified, nothing extra", () => {
    const names = new Set(c.endpoints.map((e) => e.name));
    expect([...names].filter((n) => !(n in c.kindsFile.kinds))).toEqual([]);
    expect(Object.keys(c.kindsFile.kinds).filter((n) => !names.has(n))).toEqual([]);
    expect(c.kindsFile.specSha256).toBe(createHash("sha256").update(c.rawSpec).digest("hex"));
    for (const e of c.endpoints) expect(KINDS).toContain(e.kind);
  });

  it("names its slug, logo and docs in the manifest", () => {
    expect(c.manifest.slug).toBe(slug);
    expect(c.manifest.logo).toMatch(/^\/logos\//);
    expect(c.manifest.docsUrl).toMatch(/^https:\/\//);
  });
});

describe("Coolify", () => {
  const { byName } = load("coolify");

  it("sends tools under /api/v1 of the user's own Coolify, with the token as Bearer", () => {
    const list = byName.get("list-applications")!;
    expect(list.kind).toBe("read");
    expect(list.credentialScheme).toEqual({ type: "bearer" });
    expect(buildRequest("https://coolify.example.com", list, {}).url.toString()).toBe("https://coolify.example.com/api/v1/applications");
  });

  // Coolify refuses these on GET since it moved them to POST (405).
  it("sends start, stop, restart and deploy as POST, counted as edits", () => {
    for (const n of ["start-application-by-uuid", "stop-application-by-uuid", "restart-service-by-uuid", "deploy-by-tag-or-uuid", "disable-api"]) {
      expect(byName.get(n)?.kind).toBe("edit");
      expect(byName.get(n)?.method).toBe("POST");
    }
    const deploy = buildRequest("https://coolify.example.com", byName.get("deploy-by-tag-or-uuid")!, { uuid: "abc" });
    expect(deploy.url.toString()).toBe("https://coolify.example.com/api/v1/deploy?uuid=abc");
    expect(byName.get("rollback-application-by-uuid")?.kind).toBe("edit");
    expect(byName.get("create-preview-deployment-by-application-uuid")?.kind).toBe("create");
    expect(byName.get("create-database-import")?.kind).toBe("delete");
    expect(byName.get("migrate-server-between-instances")?.kind).toBe("delete");
    expect(byName.get("delete-application-by-uuid")?.kind).toBe("delete");
    expect(byName.get("create-hetzner-server")?.kind).toBe("create");
  });

  it("checks the token on /api/v1/version", () => {
    expect(CONNECT_HINTS.coolify.checkPath).toBe("/api/v1/version");
  });
});

describe("Openship", () => {
  const { byName, manifest, endpoints } = load("openship");

  it("sends every tool to Openship's own MCP server, with the token as Bearer", () => {
    expect(manifest.mcpPath).toBe("/api/mcp");
    for (const e of endpoints) {
      expect(e.bodyEncoding).toBe("mcp");
      expect(e.path).toBe("/api/mcp");
      expect(e.credentialScheme).toEqual({ type: "bearer" });
      expect(e.summary).toBeTruthy();
    }
    const env = byName.get("patch_projects_by_id_env")!;
    const r = buildRequest("https://openship.example.com", env, { id: "proj_1", body: { upserts: [] } });
    expect(r.url.toString()).toBe("https://openship.example.com/api/mcp");
    expect(JSON.parse(r.body!).params).toEqual({ name: "patch_projects_by_id_env", arguments: { id: "proj_1", body: { upserts: [] } } });
  });

  it("holds no tool that makes tokens or signs in", () => {
    expect(endpoints.filter((e) => /^[a-z]+_(tokens?|auth)(_|$)/.test(e.name)).map((e) => e.name)).toEqual([]);
  });

  it("classifies by what the call does", () => {
    const kind = (n: string) => byName.get(n)?.kind;
    expect(kind("get_projects")).toBe("read");
    expect(kind("post_apps")).toBe("create");
    for (const n of ["post_deployments", "post_deployments_build_access", "post_deployments_by_id_rollback", "post_projects_by_id_services_by_serviceId_stop", "patch_projects_by_id_env"]) {
      expect(kind(n)).toBe("edit");
    }
    // Commands, credentials and anything that can lose data stay off until
    // someone turns delete on.
    for (const n of [
      "post_system_servers_by_id_exec",
      "post_projects_by_id_services_by_serviceId_exec",
      "post_jobs",
      "post_system_servers_by_id_managed_ssh_connection",
      "post_backup_restores_by_restoreId_apply",
      "put_projects_by_id_services_by_serviceId_env",
      "post_actions_runs_by_id_approve",
    ]) {
      expect(kind(n)).toBe("delete");
    }
    expect(endpoints.filter((e) => e.method === "POST" && e.name.startsWith("delete_") && e.kind !== "delete")).toEqual([]);
  });

  it("offers a sign-in, or a token", () => {
    expect(CONNECT_HINTS.openship.signIn).toBe(true);
    expect(CONNECT_HINTS.openship.keyPlaceholder).toBe("opsh_pat_...");
  });

  it("says what Openship's refusals mean", () => {
    const say = (status: number, body: unknown) => explainError("@zeqqat/openship", "post_projects", status, body);
    expect(say(422, { code: "TOKEN_READ_ONLY" })).toMatch(/read only/);
    expect(say(422, { code: "INVALID_TOOL_ARGUMENTS" })).toMatch(/inside body/);
    expect(say(200, "MCP error -32602: Unknown tool: post_projects")).toMatch(/doesn't have post_projects/);
    expect(say(422, { code: "CONFLICT" })).toBeUndefined();
  });
});

describe("GitHub", () => {
  const { byName } = load("github");

  it("calls api.github.com with GitHub's own operation names", () => {
    const get = byName.get("repos/get")!;
    expect(get.kind).toBe("read");
    expect(buildRequest("https://api.github.com", get, { owner: "octo", repo: "hello" }).url.toString()).toBe("https://api.github.com/repos/octo/hello");
  });

  it("classifies by what the call does", () => {
    expect(byName.get("issues/create")?.kind).toBe("create");
    expect(byName.get("pulls/merge")?.kind).toBe("edit");
    expect(byName.get("repos/delete")?.kind).toBe("delete");
    expect(byName.get("markdown/render")?.kind).toBe("read");
    expect(byName.get("actions/create-workflow-dispatch")?.kind).toBe("create");
  });

  it("is reached by signing in, with a token as the fallback", () => {
    expect(OAUTH_APPS.github.baseUrl).toBe("https://api.github.com");
    expect(CONNECT_HINTS.github.fixedUrl).toBe("https://api.github.com");
  });
});

describe("Google Analytics", () => {
  const { byName } = load("google_analytics");

  it("sends report tools to the Data API and account tools to the Admin API", () => {
    const report = byName.get("data.properties.runReport")!;
    expect(report.kind).toBe("read");
    const r = buildRequest(OAUTH_APPS.google_analytics.baseUrl, report, { propertiesId: "123", dimensions: [{ name: "date" }] });
    expect(r.url.toString()).toBe("https://analyticsdata.googleapis.com/v1beta/properties/123:runReport");
    expect(JSON.parse(r.body!)).toEqual({ dimensions: [{ name: "date" }] });

    const accounts = byName.get("admin.accountSummaries.list")!;
    const a = buildRequest(OAUTH_APPS.google_analytics.baseUrl, accounts, {});
    expect(a.url.origin).toBe("https://analyticsadmin.googleapis.com");
    expect(staysOnInstance(a.url, OAUTH_APPS.google_analytics.baseUrl)).toBe(false);
    expect(allowedExtraOrigin("zeqqat", "google_analytics", a.url)).toBe(true);
  });

  it("lets only the official copy reach the extra host", () => {
    const u = new URL("https://analyticsadmin.googleapis.com/v1beta/accountSummaries");
    expect(allowedExtraOrigin("someone", "google_analytics", u)).toBe(false);
    expect(allowedExtraOrigin("zeqqat", "github", u)).toBe(false);
    expect(allowedExtraOrigin("zeqqat", "google_analytics", new URL("https://evil.example.com/x"))).toBe(false);
  });

  it("counts acknowledging Google's terms as an edit with a reason", () => {
    expect(byName.get("admin.properties.acknowledgeUserDataCollection")?.kind).toBe("edit");
    expect(byName.get("admin.properties.delete")?.kind).toBe("delete");
  });
});

describe("Search Console", () => {
  const { byName } = load("search_console");

  it("encodes the site address into the path", () => {
    const q = byName.get("searchanalytics.query")!;
    expect(q.kind).toBe("read");
    const r = buildRequest(OAUTH_APPS.search_console.baseUrl, q, { siteUrl: "sc-domain:example.com", startDate: "2026-12-01", endDate: "2026-12-10" });
    expect(r.url.toString()).toBe("https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.com/searchAnalytics/query");
    expect(byName.get("sitemaps.submit")?.kind).toBe("edit");
    expect(byName.get("urlInspection.index.inspect")?.kind).toBe("read");
  });
});

describe("PostHog", () => {
  it("is offered by its own MCP link, with sign-in", () => {
    const p = MCP_PRESETS.find((x) => x.slug === "posthog")!;
    expect(p.url).toBe("https://mcp.posthog.com/mcp");
    expect(CONNECT_HINTS.posthog.signIn).toBe(true);
  });

  it("asks PostHog's server for its tools one by one", () => {
    expect(serverHeaders("https://mcp.posthog.com/mcp")).toEqual({ "x-posthog-mcp-mode": "tools" });
    expect(serverHeaders("https://mcp-eu.posthog.com/mcp")).toEqual({ "x-posthog-mcp-mode": "tools" });
    expect(serverHeaders("https://seo.example.com/mcp")).toEqual({});
  });
});

describe("Monid", () => {
  const { byName, endpoints } = load("monid");
  const rules = rulesFor("@zeqqat/monid")!;
  const run = (tool: string, endpoint: string) => rules.prepare!(tool, { provider: "x", endpoint });

  it("sends every tool to Monid's MCP server", () => {
    for (const e of endpoints) {
      expect(e.bodyEncoding).toBe("mcp");
      expect(e.path).toBe("/v1");
    }
    expect(CONNECT_HINTS.monid.signIn).toBe(true);
  });

  it("runs anything that doesn't delete with monid_run", () => {
    for (const p of ["/twitter/search-posts", "/free/x/search", "/apidojo/tweet-scraper", "/news/press-releases", "/remove-background", "/github/releases"]) {
      expect(run("monid_run", p)).toEqual({ inputs: { provider: "x", endpoint: p } });
    }
    expect(byName.get("monid_run")?.kind).toBe("create");
  });

  it("keeps endpoints that delete behind a delete tool", () => {
    for (const p of ["/videos/delete", "/release-inboxes/{id}", "/release-numbers/abc", "/monitors/{monitorId}/release", "/machines/{id}/delete", "/videos/%64elete"]) {
      expect(run("monid_run", p)).toHaveProperty("refuse");
      expect(run("monid_run_delete", p)).toHaveProperty("inputs");
    }
    expect(byName.get("monid_run_delete")?.kind).toBe("delete");
    expect(byName.get("monid_release_resource")?.kind).toBe("delete");
    expect(rules.sendAs!("monid_run_delete")).toBe("monid_run");
    expect(rules.sendAs!("monid_balance")).toBe("monid_balance");
  });

  it("says how to read a result that is too long", () => {
    const long = { runId: "01ABC", output: { text: "x".repeat(9000) } };
    expect(applyRules("@zeqqat/monid", "monid_run", long).notes[0]).toMatch(/runId 01ABC, outputOffset 0/);
    expect(applyRules("@zeqqat/monid", "monid_run", { runId: "01ABC", output: {} }).notes).toEqual([]);
  });
});

describe("Treg", () => {
  const { byName, endpoints } = load("treg");
  const rules = rulesFor("@zeqqat/treg")!;
  const run = (tool: string, inputs: string | Record<string, unknown>) => rules.prepare!(tool, typeof inputs === "string" ? { endpoint_id: inputs } : inputs);
  const runs = (tool: string, inputs: string | Record<string, unknown>) => expect(run(tool, inputs), JSON.stringify(inputs)).toHaveProperty("inputs");
  const refuses = (tool: string, inputs: string | Record<string, unknown>, instead: string) =>
    expect((run(tool, inputs) as { refuse?: string }).refuse, JSON.stringify(inputs)).toMatch(new RegExp(`Run it with ${instead} `));

  it("sends every tool to Treg's MCP server, all three run tools as call", () => {
    for (const e of endpoints) {
      expect(e.bodyEncoding).toBe("mcp");
      expect(e.path).toBe("/mcp/");
    }
    expect(["call", "call_edit", "call_delete"].map((t) => [byName.get(t)?.kind, rules.sendAs!(t)])).toEqual([
      ["create", "call"],
      ["edit", "call"],
      ["delete", "call"],
    ]);
    expect(rules.sendAs!("call_result")).toBe("call_result");
    expect(CONNECT_HINTS.treg.signIn).toBe(true);
  });

  it("looks things up and makes new things with call", () => {
    for (const id of [
      "tavily.search",
      "tavily.search:free",
      "crawl4ai.github.repo.releases",
      "justoneapi.imdb-title-release-expectation-query-v1",
      "dataforseo.business-data-google-my-business-updates-task-post",
      "tikhub.tiktok-web-fetch-post-comment-reply",
      "justoneapi.douyin-share-url-transfer-v1",
      "openrouter.black-forest-labs-flux-video-edit",
      "x.x.post.create",
      "tavily.search?q=how to delete a post",
      "render/v1/services",
    ]) {
      runs("call", id);
    }
    runs("call", { endpoint_id: "tavily.search", params: { query: "delete" } });
    runs("call", { endpoint_id: "diffbot.crawl-manage", params: { name: "a", delete: 0 } });
  });

  it("keeps changes and messages behind an edit tool", () => {
    for (const id of ["slack.slack.message.send", "facebook.post-update", "google-tag-manager.version-publish", "google-business-profile.review.reply", "google-analytics.analyticsadmin-properties-patch", "youtube.youtube-videos-update"]) {
      refuses("call", id, "call_edit");
      runs("call_edit", id);
    }
    // What a team's own tool does with a body can't be told from outside.
    refuses("call", { endpoint_id: "stripe/v1/refunds", body: {} }, "call_edit");
    refuses("call", { endpoint_id: "render/v1/services/1", method: "patch" }, "call_edit");
  });

  it("keeps what deletes behind a delete tool", () => {
    for (const inputs of [
      "x.delete-posts",
      "youtube.youtube-videos-delete",
      "google-business-profile.v4-reviews-deletereply",
      "sumble.organization_lists.set_deleted",
      "agentline.numbers.release",
      "slack/chat.delete?channel=1",
      "slack/chat%2Edelete",
      { endpoint_id: "render/v1/services/1", method: "DELETE" },
      { endpoint_id: "render/v1/services/1", method: "delete " },
      { endpoint_id: "google/v1/files/1", method: "POST", headers: { "X-HTTP-Method-Override": "DELETE" } },
      { endpoint_id: "diffbot.crawl-manage", params: { name: "a", delete: 1 } },
      { endpoint_id: "x.update-rules", body: { delete: { ids: ["1"] } } },
    ]) {
      refuses("call", inputs, "call_delete");
      refuses("call_edit", inputs, "call_delete");
      runs("call_delete", inputs);
    }
  });

  it("tells a failed call from one that worked", () => {
    const failed = (tool: string, data: unknown) => rules.failed!(tool, data);
    expect(failed("call", { status: 200, body: { error: "the provider's own field" }, error: null })).toBeUndefined();
    expect(failed("call", { status: 402, body: { detail: "insufficient balance" } })).toBe(402);
    expect(failed("call", { status: 503, body: {} })).toBe(503);
    expect(failed("call", { status: 200, upstream_failed: "40501" })).toBe(422);
    expect(failed("call", { error: "unknown endpoint 'x'" })).toBe(422);
    expect(failed("call", { status: 404, result_state: "empty" })).toBeUndefined();
    expect(failed("task_status", { state: "failed", call_id: "1", error: "no" })).toBeUndefined();
    expect(failed("task_status", { state: "error", call_id: "1", error: "no" })).toBe(422);
    expect(failed("balance", { detail: "invalid token", hint: "reconnect" })).toBe(422);
    expect(failed("balance", { team: "acme", balance_usd: 1, error: null, detail: null })).toBeUndefined();
  });

  it("says what to do next", () => {
    const notes = (tool: string, data: unknown) => applyRules("@zeqqat/treg", tool, data).notes.join();
    expect(notes("call", { call_id: "ab12", body: "x".repeat(9000) })).toMatch(/call_id ab12, offset 0/);
    expect(notes("call", { call_id: "ab12", body: "x" })).toBe("");
    expect(notes("call", { body: { binary: true, content_type: "audio/mpeg" } })).toMatch(/answers with a link/);
    expect(applyRules("@zeqqat/treg", "call", { status: 200, hint: null }).data).toEqual({ status: 200 });
    expect(explainError("@zeqqat/treg", "call", 402, {})).toMatch(/balance is too low/);
    expect(explainError("@zeqqat/treg", "call", 422, { hint: "Use q." })).toBe("Use q.");
  });
});

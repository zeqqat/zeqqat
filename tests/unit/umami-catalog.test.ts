import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { API_KEY_BLOCKED, umamiRules } from "../../catalog/umami/rules";
import { CONNECT_HINTS } from "../../lib/app-presets";
import { buildRequest } from "../../lib/executor";
import { convertOpenApi, KINDS, type KindMap } from "../../lib/importer/openapi";

const dir = join(__dirname, "../../catalog/umami");
const rawSpec = readFileSync(join(dir, "openapi.json"), "utf8");
const spec = JSON.parse(rawSpec);
const kindsFile = JSON.parse(readFileSync(join(dir, "kinds.json"), "utf8")) as { specSha256: string; kinds: KindMap };
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));

describe("bundled Umami catalog", () => {
  const { endpoints, warnings } = convertOpenApi(spec, {
    orgSlug: "zeqqat",
    integrationSlug: "umami",
    kinds: kindsFile.kinds,
    nameFrom: manifest.nameFrom,
  });
  const byName = new Map(endpoints.map((e) => [e.name, e]));

  it("imports every operation of Umami's API", () => {
    const operations = Object.values(spec.paths as Record<string, object>).reduce(
      (n: number, item) => n + Object.keys(item).filter((k) => ["get", "post", "put", "patch", "delete"].includes(k)).length,
      0,
    );
    expect(operations).toBe(179);
    expect(endpoints).toHaveLength(operations);
    expect(warnings).toEqual([]);
  });

  it("keeps the kind map in step with the spec: every endpoint classified, nothing extra", () => {
    const names = new Set(endpoints.map((e) => e.name));
    expect([...names].filter((n) => !(n in kindsFile.kinds))).toEqual([]);
    expect(Object.keys(kindsFile.kinds).filter((n) => !names.has(n))).toEqual([]);
    expect(kindsFile.specSha256).toBe(createHash("sha256").update(rawSpec).digest("hex"));
    for (const e of endpoints) expect(KINDS).toContain(e.kind);
  });

  it("sends a pasted API key as a Bearer token to paths under /api", () => {
    const stats = byName.get("getWebsiteStats")!;
    expect(stats.kind).toBe("read");
    expect(stats.credentialScheme).toEqual({ type: "bearer" });
    const { url } = buildRequest("https://analytics.example.com", stats, { websiteId: "abc", startAt: 1, endAt: 2 });
    expect(url.toString()).toBe("https://analytics.example.com/api/websites/abc/stats?startAt=1&endAt=2");
  });

  it("sorts writes away from reads", () => {
    expect(byName.get("deleteWebsite")?.kind).toBe("delete");
    expect(byName.get("createWebsite")?.kind).toBe("create");
  });

  it("explains the pages Umami keeps from API keys", () => {
    expect(API_KEY_BLOCKED.size).toBeGreaterThan(0);
    for (const n of API_KEY_BLOCKED) expect(byName.has(n), n).toBe(true);
    const [one] = API_KEY_BLOCKED;
    expect(umamiRules.explainError?.(one, 403, {})).toMatch(/never lets an API key/);
  });

  it("has its logo and connect hints", () => {
    expect(existsSync(join(__dirname, "../../public", manifest.logo))).toBe(true);
    expect(CONNECT_HINTS.umami.checkPath).toBe("/api/me");
  });
});

import { describe, expect, it } from "vitest";
import { neededFrom, parseDefinition, shareable, slotsOf } from "../../lib/loops/definition";
import { GUIDE_EXAMPLE } from "../../lib/loops/guide";
import { checkCondition, holds } from "../../lib/workflows/condition";
import { normalizeCalls, parseSteps } from "../../lib/workflows/definition";
import { pickOutputs } from "../../lib/workflows/engine";
import { fill, knownName, readPath, templateNames, type TemplateScope } from "../../lib/workflows/template";

const scope: TemplateScope = {
  now: new Date("2026-12-23T10:00:00Z"),
  lap: 3,
  vars: { domain: "example.com", empty: "" },
  steps: { numbers: { pages: { rows: [{ x: "/", y: 40 }, { x: "/blog", y: 12 }, { x: "/pricing", y: 3 }], total: 55, none: null } } },
};

describe("templates", () => {
  it("fills dates, vars and earlier outputs, keeping types", () => {
    expect(fill({ a: "{{today}}", b: "{{daysAgo 7}}", c: "{{daysAgoMs 1}}", d: "{{lap}}", e: "https://{{vars.domain}}/x", f: "{{steps.numbers.pages.rows}}", g: "{{steps.numbers.pages.rows.*.y}}" }, scope)).toEqual({
      a: "2026-12-23",
      b: "2026-12-16",
      c: Date.parse("2026-12-22T10:00:00Z"),
      d: 3,
      e: "https://example.com/x",
      f: scope.steps.numbers.pages && (scope.steps.numbers.pages as { rows: unknown }).rows,
      g: [40, 12, 3],
    });
  });

  it("turns a list into the next app's shape", () => {
    expect(fill({ $each: "{{steps.numbers.pages.rows}}", $as: "https://{{vars.domain}}{{item.x}}", $where: "item.y > 5" }, scope)).toEqual(["https://example.com/", "https://example.com/blog"]);
    expect(fill({ $text: ["Top pages:\n", { $each: "{{steps.numbers.pages.rows}}", $as: "{{index}}. {{item.x}}: {{item.y}}", $max: 2, $join: "\n" }] }, scope)).toBe("Top pages:\n1. /: 40\n2. /blog: 12");
  });

  it("says what is missing instead of sending a blank", () => {
    const missing: string[] = [];
    fill({ a: "{{steps.numbers.pages.nope}}", b: "x {{vars.empty}}", c: "{{steps.numbers.pages.nope ?? 0}}", d: { $each: "{{steps.numbers.pages.total}}" } }, scope, missing);
    expect(missing).toHaveLength(3);
    expect(missing[0]).toBe("steps.numbers.pages.nope");
    expect(missing[1]).toBe("vars.empty");
    expect(missing[2]).toContain("needs a list");
  });

  it("leaves secret handles for the executor", () => {
    expect(fill({ env: "A={{zq_secret_abcdefghijklmnop}}", k: "{{zq_secret_abcdefghijklmnop}}" }, scope)).toEqual({ env: "A={{zq_secret_abcdefghijklmnop}}", k: "{{zq_secret_abcdefghijklmnop}}" });
  });

  it("never fills a template that came in with the data", () => {
    const s = { ...scope, steps: { a: { b: { t: "{{vars.domain}}" } } } };
    expect(fill({ x: "{{steps.a.b.t}}", y: "got {{steps.a.b.t}}" }, s)).toEqual({ x: "{{vars.domain}}", y: "got {{vars.domain}}" });
  });

  it("doesn't reach into prototypes", () => {
    expect(readPath({}, "constructor.name")).toBeUndefined();
    expect(fill("{{vars.constructor}}", scope, [])).toBe("{{vars.constructor}}");
  });

  it("catches typos when the loop is saved", () => {
    const errors: string[] = [];
    templateNames({ a: "{{todya}}", b: "{{item.x}}", c: { $each: "{{steps.a.b.c}}", $as: "{{item.x}}" }, d: "{{lap ?? oops}}" }, errors);
    expect(errors).toHaveLength(3);
  });
});

describe("conditions", () => {
  it("compares, joins and negates", () => {
    expect(holds("steps.numbers.pages.total > 50 && vars.domain == 'example.com'", scope)).toBe(true);
    expect(holds("steps.numbers.pages.total > 100 || lap >= 3", scope)).toBe(true);
    expect(holds("!steps.numbers.pages.rows", scope)).toBe(false);
    expect(holds("vars.domain contains EXAMPLE", scope)).toBe(false); // an unquoted word is a name
    expect(holds('vars.domain contains "EXAMPLE"', scope)).toBe(true);
    expect(holds("steps.numbers.pages.rows.length == 3", scope)).toBe(true);
  });

  it("a missing value is never above or below anything", () => {
    expect(holds("steps.numbers.pages.nope > 0", scope)).toBe(false);
    expect(holds("steps.numbers.pages.nope < 1", scope)).toBe(false);
    expect(holds("steps.numbers.pages.nope == null", scope)).toBe(true);
  });

  it("refuses what it can't read", () => {
    const known = (n: string) => knownName(n);
    for (const bad of ["", "a >", "steps.a.b.c >", "1 + 1", "process.exit()", "lap = 3", "lap 3", "steps.a.b.c == done"]) expect(checkCondition(bad, known).error, bad).toBeTruthy();
    expect(checkCondition('steps.a.b.c == "done" && lap > 1', known).error).toBeUndefined();
  });
});

describe("workflow steps", () => {
  it("reads calls in every form zeqqat_search gives", () => {
    expect(normalizeCalls("umami.getWebsiteStats")).toBe("umami.getWebsiteStats");
    expect(normalizeCalls("@zeqqat/umami.http.get_website_stats")).toBe("umami.get_website_stats");
    expect(normalizeCalls("dokploy.application.deploy")).toBe("dokploy.application.deploy");
    expect(normalizeCalls("github.projects/list-for-user")).toBe("github.projects/list-for-user");
    expect(normalizeCalls("umami")).toBeNull();
  });

  it("caps retries and polls", () => {
    const errors: string[] = [];
    const [s] = parseSteps([{ id: "a", calls: "x.y", retries: 99, poll: { until: "result.ok", every_s: 0, for_s: 1e9 } }], "steps[0]", errors);
    expect(errors).toEqual([]);
    expect(s.retries).toBe(5);
    expect(s.poll).toEqual({ until: "result.ok", every_s: 5, for_s: 21600 });
  });

  it("keeps only the outputs that were named, and notes what wasn't there", () => {
    const r = pickOutputs({ outputs: { total: "stats.total", gone: "stats.nope" } }, { stats: { total: 7, secret: 1 } });
    expect(r.output).toEqual({ total: 7 });
    expect(r.note).toContain("gone");
  });
});

describe("loop definitions", () => {
  const parse = (steps: unknown, more: object = {}) => parseDefinition({ steps, kpi: { name: "K", aim: "up" }, ...more }, "growth");

  it("the guide's example is a valid loop", () => {
    const r = parseDefinition(GUIDE_EXAMPLE.definition, "growth");
    expect(r.ok ? [] : r.errors).toEqual([]);
    if (r.ok) expect(slotsOf(r.def)).toEqual([{ app: "umami" }, { app: "openseo" }]);
  });

  it("a step may only read outputs that were named, from a step that ran before", () => {
    const wf = (steps: unknown[]) => [{ id: "w", title: "W", type: "workflow", steps }];
    const errs = (r: ReturnType<typeof parse>) => (r.ok ? [] : r.errors).join("\n");
    expect(errs(parse(wf([{ id: "a", calls: "x.y" }, { id: "b", calls: "x.z", inputs: { q: "{{steps.w.a.total}}" } }])))).toContain('needs outputs: { total');
    expect(errs(parse(wf([{ id: "a", calls: "x.y", inputs: { q: "{{steps.w.b.t}}" } }, { id: "b", calls: "x.z", outputs: { t: "t" } }])))).toContain("runs after it");
    expect(errs(parse(wf([{ id: "a", calls: "x.y", inputs: { q: "{{steps.nope.b.t}}" } }])))).toContain('no step has the id "nope"');
    expect(errs(parse(wf([{ id: "a", calls: "x.y", inputs: { q: "{{vars.site}}" } }])))).toContain('vars has no "site"');
    // A step may undo itself with its own output.
    expect(errs(parse(wf([{ id: "a", calls: "x.make", outputs: { id: "id" }, compensate: { calls: "x.drop", inputs: { id: "{{steps.w.a.id}}" } } }])))).toBe("");
  });

  it("names what an AI step has to hand back", () => {
    const r = parse([
      { id: "write", title: "Write", type: "ai", instructions: "Write it." },
      { id: "send", title: "Send", type: "workflow", steps: [{ id: "post", calls: "x.post", if: "steps.write.ready == true", inputs: { title: "{{steps.write.title}}" } }] },
    ]);
    expect(r.ok && neededFrom(r.def, "write").sort()).toEqual(["ready", "title"]);
  });

  it("a shared copy has no values and no instances", () => {
    const r = parse([{ id: "w", title: "W", type: "workflow", steps: [{ id: "a", calls: "x.y", inputs: { s: "{{vars.site}}" } }] }], { vars: { site: "example.com" }, instances: { x: "prod" } });
    if (!r.ok) throw new Error(r.errors.join());
    expect(shareable(r.def).vars).toEqual({ site: "" });
    expect(shareable(r.def).instances).toBeUndefined();
    expect(JSON.stringify(shareable(r.def))).not.toMatch(/example\.com|prod/);
  });
});

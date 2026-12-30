import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findApps, parseTags, tagChoices, tagsOf } from "../../lib/app-find";
import { APP_ABOUT, MCP_PRESETS } from "../../lib/app-presets";

const apps = [
  { slug: "coolify", name: "Coolify", more: ["production", "coolify.example.com"] },
  { slug: "youtube", name: "YouTube" },
  { slug: "treg", name: "Treg" },
  { slug: "umami", name: "Umami" },
  { slug: "constructor", name: "My App" },
];
const found = (q: string, tags: Parameters<typeof findApps>[2] = []) => findApps(apps, q, tags).map((a) => a.slug);

describe("finding an app", () => {
  it("looks in the name, what it does, its tags and its instances, every word", () => {
    expect(found("")).toHaveLength(5);
    expect(found("YOU")).toEqual(["youtube"]);
    expect(found("web analytics")).toEqual(["umami"]);
    expect(found("devops")).toEqual(["coolify"]);
    expect(found("coolify.example")).toEqual(["coolify"]);
    expect(found("umami youtube")).toEqual([]);
  });
  it("adds up tags and narrows the search", () => {
    expect(found("", ["DevOps"])).toEqual(["coolify"]);
    expect(found("", ["DevOps", "Social"])).toEqual(["coolify", "youtube", "treg"]);
    expect(found("treg", ["Social"])).toEqual(["treg"]);
    expect(found("umami", ["Social"])).toEqual([]);
  });
  it("offers only tags that find something, in one order", () => {
    expect(tagChoices(apps)).toEqual(["DevOps", "Social", "SEO", "Analytics", "AI media", "Data"]);
    expect(tagChoices([{ slug: "youtube" }, { slug: "coolify" }])).toEqual(["DevOps", "Social"]);
    expect(tagChoices([{ slug: "constructor" }])).toEqual([]);
  });
  it("reads tags from the address, and nothing it doesn't know", () => {
    expect(parseTags("Social,DevOps,Nope")).toEqual(["DevOps", "Social"]);
    expect(parseTags("AI media")).toEqual(["AI media"]);
    expect(parseTags(undefined)).toEqual([]);
    expect(parseTags(["Social"])).toEqual([]);
  });
  it("every app Zeqqat knows has a tag and a line about it", () => {
    const known = [...readdirSync("catalog", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name), ...MCP_PRESETS.map((p) => p.slug)];
    expect(known.length).toBeGreaterThan(10);
    expect(known.filter((s) => tagsOf(s).length === 0 || !APP_ABOUT[s])).toEqual([]);
  });
});

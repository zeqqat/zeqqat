import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GRID_APPS } from "../../lib/app-grid";
import { MCP_PRESETS } from "../../lib/app-presets";
import { YOUTUBE_SLUG } from "../../lib/oauth-apps";
import { STUDIO_SLUG } from "../../lib/paid/settings";

const root = join(__dirname, "../..");

describe("the picture's app grid", () => {
  it("shows every app people can connect, and only those", () => {
    // Zeqqat Studio is ours, and only there while Zeqqat takes payments.
    // YouTube waits for Google's approval: it goes in the grid with it.
    const catalog = readdirSync(join(root, "catalog")).filter((s) => existsSync(join(root, "catalog", s, "manifest.json")) && s !== STUDIO_SLUG && s !== YOUTUBE_SLUG);
    const real = [...new Set([...catalog, ...MCP_PRESETS.map((p) => p.slug)])].sort();
    expect(GRID_APPS.map((a) => a.slug).sort()).toEqual(real);
  });
  it("has a logo file for each", () => {
    for (const a of GRID_APPS) expect(existsSync(join(root, "public", a.logo)), a.logo).toBe(true);
  });
});

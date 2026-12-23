import { describe, expect, it } from "vitest";
import { openWithoutDokploy } from "../../lib/setup-gate";

describe("openWithoutDokploy", () => {
  it("keeps the overview and Releases open", () => {
    for (const p of ["", "/", "/releases", "/releases/"]) expect(openWithoutDokploy(p)).toBe(true);
  });
  it("keeps Loops open, and the page of a call a lap links to", () => {
    for (const p of ["/loops", "/loops/weekly", "/activity/call/abc"]) expect(openWithoutDokploy(p)).toBe(true);
  });
  it("holds every other dashboard page back", () => {
    for (const p of [
      "/mcp-urls",
      "/apps",
      "/apps/abc",
      "/tools",
      "/dokploy-integrations",
      "/policies/new",
      "/activity",
      "/members",
      "/settings",
      "/self-host",
      "/releases-old",
    ]) {
      expect(openWithoutDokploy(p)).toBe(false);
    }
  });
});

import { describe, expect, it } from "vitest";
import { gaConfigScript, gaMeasurementId, isPublicPage } from "../../lib/google-analytics";

describe("gaMeasurementId", () => {
  it("accepts a GA4 measurement ID", () => {
    expect(gaMeasurementId("G-ABC123XYZ")).toBe("G-ABC123XYZ");
    expect(gaMeasurementId("  g-abc123xyz ")).toBe("G-ABC123XYZ");
  });

  it("refuses anything else, so nothing odd reaches the inline script", () => {
    expect(gaMeasurementId(undefined)).toBeNull();
    expect(gaMeasurementId("")).toBeNull();
    expect(gaMeasurementId("UA-12345-1")).toBeNull();
    expect(gaMeasurementId("G-1');alert(1);//")).toBeNull();
  });
});

describe("isPublicPage", () => {
  it("counts the public pages", () => {
    for (const p of ["/", "/blog", "/blog/some-post", "/docs/x", "/about", "/privacy", "/signup", "/releases", "/i/mcp-gateway", "/i/blog/dokploy/x"]) {
      expect(isPublicPage(p)).toBe(true);
    }
  });

  it("leaves the dashboard and account flows out", () => {
    for (const p of ["/gaita", "/gaita/default", "/gaita/settings", "/gaita/mcp/x/abc", "/account", "/oauth/consent", "/invite/abc", "/reset-password", null]) {
      expect(isPublicPage(p)).toBe(false);
    }
  });
});

describe("gaConfigScript", () => {
  it("configures the given ID", () => {
    expect(gaConfigScript("G-ABC123XYZ")).toContain("gtag('config','G-ABC123XYZ')");
  });
});

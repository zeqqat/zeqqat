import { describe, expect, it } from "vitest";
import { isRecordedPage } from "../../lib/umami-pages";
import { umamiDistinctId } from "../../lib/umami";

describe("isRecordedPage", () => {
  it("records the public site", () => {
    for (const p of ["/", "/i/mcp-gateway", "/i/blog/dokploy/x", "/docs", "/about?utm_source=x"]) expect(isRecordedPage(p)).toBe(true);
  });
  it("never records the app or forms", () => {
    for (const p of ["/gaita", "/gaita/default/activity", "/signin", "/signup", "/oauth/authorize?client_id=x", "/invite/abc", null]) {
      expect(isRecordedPage(p)).toBe(false);
    }
  });
});

describe("umamiDistinctId", () => {
  it("is stable, short and not the account id", () => {
    const id = umamiDistinctId("0b6f0a1e-1111-2222-3333-444455556666");
    expect(id).toBe(umamiDistinctId("0b6f0a1e-1111-2222-3333-444455556666"));
    expect(id).toHaveLength(32);
    expect(id).not.toContain("0b6f0a1e");
  });
});

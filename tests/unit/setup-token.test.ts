import { describe, expect, it } from "vitest";
import { setupToken, setupTokenMatches } from "../../lib/setup-token";

describe("setup token", () => {
  it("counts empty and blank as unset", () => {
    expect(setupToken({})).toBeNull();
    expect(setupToken({ ZEQQAT_SETUP_TOKEN: "" })).toBeNull();
    expect(setupToken({ ZEQQAT_SETUP_TOKEN: "  " })).toBeNull();
    expect(setupToken({ ZEQQAT_SETUP_TOKEN: " abc " })).toBe("abc");
  });

  it("matches only the exact token, ignoring spaces around a paste", () => {
    expect(setupTokenMatches("abc", "abc")).toBe(true);
    expect(setupTokenMatches("abc", " abc\n")).toBe(true);
    for (const wrong of [null, undefined, "", " ", "ab", "abcd", "ABC"]) expect(setupTokenMatches("abc", wrong)).toBe(false);
  });
});

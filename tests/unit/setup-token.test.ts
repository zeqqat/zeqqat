import { describe, expect, it } from "vitest";
import { setupToken, setupTokenCookie, setupTokenMatches, setupTokenPlace } from "../../lib/setup-token";

describe("setup token", () => {
  const secrets = { BETTER_AUTH_SECRET: "one", ZEQQAT_ENCRYPTION_KEY: "two", DATABASE_URL: "three" };

  it("uses ZEQQAT_SETUP_TOKEN when it is set", () => {
    expect(setupToken({ ...secrets, ZEQQAT_SETUP_TOKEN: " abc " })).toBe("abc");
    expect(setupTokenPlace({ ZEQQAT_SETUP_TOKEN: "abc" })).toBe("settings");
  });

  it("otherwise makes one that stays the same, and depends on every secret", () => {
    const made = setupToken(secrets);
    expect(made).toMatch(/^[0-9a-f]{32}$/);
    for (const blank of ["", "  "]) {
      expect(setupToken({ ...secrets, ZEQQAT_SETUP_TOKEN: blank })).toBe(made);
      expect(setupTokenPlace({ ZEQQAT_SETUP_TOKEN: blank })).toBe("log");
    }
    for (const k of Object.keys(secrets)) expect(setupToken({ ...secrets, [k]: "other" })).not.toBe(made);
  });

  it("never leaves an install without one, even with no secrets", () => {
    const made = setupToken({});
    expect(made).toMatch(/^[0-9a-f]{32}$/);
    expect(setupToken({})).toBe(made);
  });

  it("reads the cookie the sign-in page sets", () => {
    expect(setupTokenCookie(new Headers({ cookie: "a=1; zq_setup=x%3Dy; b=2" }))).toBe("x=y");
    expect(setupTokenCookie(new Headers({ cookie: "xzq_setup=no; zq_setup=%" }))).toBeNull();
    expect(setupTokenCookie(null)).toBeNull();
  });

  it("matches only the exact token, ignoring spaces around a paste", () => {
    expect(setupTokenMatches("abc", "abc")).toBe(true);
    expect(setupTokenMatches("abc", " abc\n")).toBe(true);
    for (const wrong of [null, undefined, "", " ", "ab", "abcd", "ABC"]) expect(setupTokenMatches("abc", wrong)).toBe(false);
  });
});

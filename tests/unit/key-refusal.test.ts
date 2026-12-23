import { describe, expect, it } from "vitest";
import { keyRefusal } from "../../lib/key-refusal";

describe("keyRefusal", () => {
  it("doesn't blame the key when Coolify's API is off", () => {
    const text = keyRefusal(403, '{"success":false,"message":"API is disabled."}');
    expect(text).toContain("switched off");
    expect(text).toContain("Enable API Access");
    expect(text).not.toContain("create a new one");
  });

  it("passes on the app's own reason for a 403", () => {
    expect(keyRefusal(403, '{"success":false,"message":"You are not allowed to access the API."}')).toContain(
      "You are not allowed to access the API.",
    );
    expect(keyRefusal(403, '{"message":"Missing required permissions: read"}')).toContain("Missing required permissions: read");
  });

  it("copes with a 403 that gives no reason", () => {
    for (const body of ["", "<html>blocked</html>", "null", '{"message":5}']) {
      expect(keyRefusal(403, body)).toContain("refused that key. Check");
    }
  });

  it("blames the key for a 401 and leaves other answers alone", () => {
    expect(keyRefusal(401, '{"message":"Unauthenticated."}')).toContain("didn't accept that key");
    expect(keyRefusal(404, "")).toBeNull();
    expect(keyRefusal(500, "")).toBeNull();
  });
});

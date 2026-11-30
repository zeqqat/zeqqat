import { describe, expect, it } from "vitest";
import { redirectUriAllowed, registeredName } from "../../lib/oauth-register";

describe("redirectUriAllowed", () => {
  it("takes https, loopback http and app schemes", () => {
    expect(redirectUriAllowed("https://www.perplexity.ai/rest/connections/oauth_callback")).toBe(true);
    expect(redirectUriAllowed("http://localhost:7777/oauth/callback")).toBe(true);
    expect(redirectUriAllowed("http://127.0.0.1/cb")).toBe(true);
    expect(redirectUriAllowed("com.google.gemini:/oauth")).toBe(true);
    expect(redirectUriAllowed("cursor://anysphere.cursor-retrieval/oauth/callback")).toBe(true);
  });
  it("refuses everything else", () => {
    expect(redirectUriAllowed("http://example.com/cb")).toBe(false);
    expect(redirectUriAllowed("javascript:alert(1)")).toBe(false);
    expect(redirectUriAllowed("data:text/html,hi")).toBe(false);
    expect(redirectUriAllowed("https://example.com/cb#frag")).toBe(false);
    expect(redirectUriAllowed("myapp:/cb")).toBe(false);
    expect(redirectUriAllowed("not a uri")).toBe(false);
  });
});

describe("registeredName", () => {
  it("shows the one https host, not the claimed name", () => {
    expect(registeredName("Claude", ["https://evil.example/cb"])).toBe("evil.example");
  });
  it("names the shared domain when https redirects span several hosts (Gemini)", () => {
    expect(
      registeredName("Google", [
        "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-x",
        "https://oauth-redirect-sandbox.googleusercontent.com/r/user_bound_custom-mcp-x",
      ]),
    ).toBe("googleusercontent.com");
  });
  it("keeps a native app's name, capped and cleaned", () => {
    expect(registeredName("Gemini CLI", ["http://localhost:7777/cb"])).toBe("Gemini CLI");
    expect(registeredName("a\u0000b".padEnd(80, "x"), ["http://localhost/cb"]).length).toBe(40);
    expect(registeredName(undefined, ["http://localhost/cb"])).toBe("An MCP app");
  });
});

import { describe, expect, it } from "vitest";
import { cleanAgentName, cleanEmail } from "../../lib/agent-signup";
import { authMd } from "../../lib/auth-md";
import { connectPrompt } from "../../lib/connect-prompt";

describe("the name an AI gives itself", () => {
  it("keeps ordinary names and versions", () => {
    expect(cleanAgentName("Claude Code")).toBe("Claude Code");
    expect(cleanAgentName("Codex 1.4 (cloud)")).toBe("Codex 1.4 (cloud)");
  });
  it("can't look like a checked host, or carry markup", () => {
    expect(cleanAgentName("claude.ai")).toBe("claude ai");
    expect(cleanAgentName("https://claude.ai/x")).toBe("https claude ai x");
    expect(cleanAgentName("a\u202Eb\n<b>")).toBe("a b b");
  });
  it("is never empty or long", () => {
    for (const x of [undefined, 4, "", " . ", "\u0000"]) expect(cleanAgentName(x)).toBe("An AI agent");
    expect(cleanAgentName("x".repeat(90))).toHaveLength(40);
  });
});

describe("the email", () => {
  it("is lowercased", () => expect(cleanEmail(" Ada@Example.com ")).toBe("ada@example.com"));
  it("must look like one", () => {
    for (const x of [null, "", "ada", "ada@localhost", "a b@example.com", "<x>@example.com", `${"a".repeat(250)}@example.com`]) expect(cleanEmail(x)).toBeNull();
  });
});

describe("what the AI is told", () => {
  it("uses the install's own address everywhere", () => {
    expect(connectPrompt("https://z.example/mcp")).toContain("https://z.example/auth.md");
    const md = authMd("https://z.example");
    expect(md).toContain("https://z.example/agent/identity");
    expect(md).not.toContain("zeqqat.com");
    expect(md).not.toMatch(/\u2014/);
  });
});

describe("/auth.md on an install nobody owns", () => {
  it("tells the AI about the setup token and where it is", () => {
    expect(authMd("https://z.example", "log")).toContain("grep 'Setup token'");
    expect(authMd("https://z.example", "settings")).toContain("`ZEQQAT_SETUP_TOKEN`");
    expect(authMd("https://z.example", "claim")).toContain("**Self-host** page");
    for (const place of ["log", "settings", "claim"] as const) expect(authMd("https://z.example", place)).toContain("Never ask for it in the chat");
  });

  it("leaves that section out once it has an owner", () => {
    expect(authMd("https://z.example")).not.toContain("Nobody owns this Zeqqat yet");
  });
});

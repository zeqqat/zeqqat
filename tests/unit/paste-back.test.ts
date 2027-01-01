import { describe, expect, it } from "vitest";
import { pastesBack, takesPaste } from "../../lib/paste-back";

describe("apps that finish a sign-in by hand", () => {
  it("knows T3 Code, on a loopback address only", () => {
    expect(pastesBack("T3 Code", "http://127.0.0.1:56683/callback")).toBe(true);
    expect(pastesBack("T3 Code", "http://localhost:56683/callback")).toBe(true);
    expect(pastesBack("T3 Code", "https://example.com/callback")).toBe(false);
    expect(pastesBack("Not T3 Code", "http://127.0.0.1:56683/callback")).toBe(false);
  });
  it("sends every other app's browser back as before", () => {
    for (const name of ["claude.ai", "Claude Code", "Codex", "Cursor"]) expect(pastesBack(name, "http://localhost:3118/callback")).toBe(false);
  });
  it("tells only Claude Code's people they can paste, never the Claude app's", () => {
    expect(takesPaste("claude.ai", "http://localhost:3118/callback")).toBe(true);
    // It registers as "Claude Code (<the name you gave the server>)".
    expect(takesPaste("Claude Code (zeqqat)", "http://localhost:63043/callback")).toBe(true);
    expect(takesPaste("claude.ai", "https://claude.ai/api/mcp/auth_callback")).toBe(false);
    expect(takesPaste("Codex", "http://127.0.0.1:4000/callback")).toBe(false);
  });
});

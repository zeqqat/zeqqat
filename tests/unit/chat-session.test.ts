import { describe, expect, it } from "vitest";
import { chatAppFrom, chatIdFrom, chatLabel, newChatId, withApp } from "../../lib/chat-session";

const req = (id?: string) => new Request("https://x.test/mcp", { method: "POST", headers: id ? { "Mcp-Session-Id": id } : {} });

describe("chat session ids", () => {
  it("hands out ids that it reads back", () => {
    const id = newChatId();
    expect(id).toMatch(/^zqc_/);
    expect(chatIdFrom(req(id))).toBe(id);
    expect(newChatId()).not.toBe(id);
  });
  it("ignores missing or foreign ids", () => {
    expect(chatIdFrom(req())).toBeNull();
    expect(chatIdFrom(req("some-other-server-session"))).toBeNull();
    expect(chatIdFrom(req("zqc_" + "x".repeat(200)))).toBeNull();
  });
  it("carries the name an agent gave itself, and still reads as the same chat", () => {
    const id = newChatId();
    const sent = withApp(id, "claude-code");
    expect(sent).toMatch(/^[\x21-\x7e]+$/);
    expect(chatIdFrom(req(sent))).toBe(id);
    expect(chatAppFrom(req(sent))).toBe("claude-code");
    expect(chatAppFrom(req(id))).toBeNull();
    expect(withApp(id, null)).toBe(id);
    expect(withApp(id, "x".repeat(200))).toBe(id);
  });
  it("labels a chat by its last 4 characters", () => {
    expect(chatLabel("zqc_abcdefghijklmnopWXYZ")).toBe("WXYZ");
  });
});

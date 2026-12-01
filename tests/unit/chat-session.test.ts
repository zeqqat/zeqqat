import { describe, expect, it } from "vitest";
import { chatIdFrom, chatLabel, newChatId } from "../../lib/chat-session";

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
  it("labels a chat by its last 4 characters", () => {
    expect(chatLabel("zqc_abcdefghijklmnopWXYZ")).toBe("WXYZ");
  });
});

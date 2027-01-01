import { describe, expect, it } from "vitest";
import { clientSays } from "../../lib/agent-live";
import { agentFull, agentsInside, isHarness } from "../../lib/harness";

describe("agents inside an app that runs them", () => {
  it("lists T3 Code's agents, never T3 Code itself", () => {
    expect(isHarness("T3 Code")).toBe(true);
    expect(agentsInside("T3 Code", ["claude-code", "codex-mcp-client", "t3-code", "new-agent"])).toEqual(["claude-code", "codex-mcp-client", "new-agent"]);
    expect(agentFull("T3 Code", "claude-code")).toBe("Claude Code in T3 Code");
    expect(agentFull("T3 Code", "codex-mcp-client")).toBe("Codex in T3 Code");
    expect(agentFull("T3 Code", null)).toBe("T3 Code");
  });
  it("leaves single agents alone, whatever they call themselves", () => {
    for (const [host, app] of [["chatgpt.com", "openai-mcp"], ["claude.ai", "claude-code"], ["claude.ai", "Anthropic/ClaudeAI"], ["Cursor", "cursor-vscode"], ["Google", "gemini-app"], ["opencode", "opencode"]])
      expect(agentsInside(host, [app]), host).toEqual([]);
  });
  it("in an app Zeqqat doesn't know, only counts agents it does", () => {
    expect(agentsInside("Some Bot", ["some-bot-client", "claude-code"])).toEqual(["claude-code"]);
  });
});

describe("what an agent says about itself", () => {
  it("is read from initialize and from every newer request", () => {
    expect(clientSays({ protocolVersion: "2025-11-25", clientInfo: { name: " codex-mcp-client\n", version: "1.2" } })).toEqual({ app: "codex-mcp-client", version: "1.2", protocol: "2025-11-25" });
    expect(clientSays({ name: "zeqqat_read", _meta: { "io.modelcontextprotocol/clientInfo": { name: "claude-code", version: "2" }, "io.modelcontextprotocol/protocolVersion": "2026-07-28" } })).toEqual({ app: "claude-code", version: "2", protocol: "2026-07-28" });
    expect(clientSays(undefined)).toEqual({ app: null, version: null, protocol: null });
    expect(clientSays({ clientInfo: { name: 5 } })).toEqual({ app: null, version: null, protocol: null });
  });
});

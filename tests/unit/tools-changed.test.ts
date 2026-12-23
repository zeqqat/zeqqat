import { describe, expect, it } from "vitest";
import { diffTools, onlyReachableAdded, onlyWording, toolParts, type ToolsDiff } from "../../lib/tools-changed";

const diff = (parts: string[]): ToolsDiff => ({ added: [], removed: [], changed: [{ name: "zeqqat_read", parts }] });

describe("onlyWording", () => {
  it("lets description, title and result-shape changes wait", () => {
    expect(onlyWording(diff(["description"]))).toBe(true);
    expect(onlyWording(diff(["outputs"]))).toBe(true);
    expect(onlyWording(diff(["description", "outputs", "title"]))).toBe(true);
  });
  it("asks for a reconnect when inputs change or tools come and go", () => {
    expect(onlyWording(diff(["inputs"]))).toBe(false);
    expect(onlyWording({ added: ["zeqqat_new"], removed: [], changed: [] })).toBe(false);
    expect(onlyWording({ added: [], removed: ["zeqqat_old"], changed: [] })).toBe(false);
  });
});

describe("toolParts", () => {
  const tool = (desc: string, required: string[] = ["reason"]) => ({
    name: "zeqqat_read",
    description: "Run a read tool",
    inputSchema: { type: "object", required, properties: { reason: { type: "string", description: desc } } },
  });
  it("counts a parameter's new wording as a description change, not an input change", () => {
    const d = diffTools(toolParts([tool("old words")]), toolParts([tool("new words")]));
    expect(d?.changed).toEqual([{ name: "zeqqat_read", parts: ["description"] }]);
    expect(onlyWording(d)).toBe(true);
  });
  it("counts a new required input as an input change", () => {
    const d = diffTools(toolParts([tool("w", [])]), toolParts([tool("w")]));
    expect(d?.changed).toEqual([{ name: "zeqqat_read", parts: ["inputs"] }]);
  });
});

describe("onlyReachableAdded", () => {
  const d = (added: string[], removed: string[] = [], parts: string[] = []): ToolsDiff => ({ added, removed, changed: parts.length ? [{ name: "zeqqat_read", parts }] : [] });
  it("spares people a reconnect when the only new tool can be called already", () => {
    expect(onlyReachableAdded(d(["zeqqat_loop"]))).toBe(true);
    expect(onlyReachableAdded(d(["zeqqat_loop"], [], ["description"]))).toBe(true);
  });
  it("still asks for one when anything else is new, gone or different", () => {
    expect(onlyReachableAdded(d([]))).toBe(false);
    expect(onlyReachableAdded(d(["zeqqat_loop", "zeqqat_new"]))).toBe(false);
    expect(onlyReachableAdded(d(["zeqqat_loop"], ["zeqqat_old"]))).toBe(false);
    expect(onlyReachableAdded(d(["zeqqat_loop"], [], ["inputs"]))).toBe(false);
    expect(onlyReachableAdded(null)).toBe(false);
  });
});

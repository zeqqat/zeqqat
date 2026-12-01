import { describe, expect, it } from "vitest";
import { onlyWording, type ToolsDiff } from "../../lib/tools-changed";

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

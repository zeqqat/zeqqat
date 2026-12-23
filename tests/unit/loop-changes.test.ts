import { describe, expect, it } from "vitest";
import { changeLine, changeState, gistOf, shorten } from "../../lib/loops/changes";

describe("what a lap changed", () => {
  it("says in a line what was sent, without ids or markup", () => {
    expect(gistOf({ projectId: "p1", title: "Top pages", html: "<html></html>", keywords: ["a", "b"], more: "x" })).toBe("title: Top pages · keywords: a, b");
    expect(gistOf({ projectId: "p1" })).toBeNull();
    expect(gistOf(null)).toBeNull();
  });
  it("cuts long text and says so", () => {
    expect(shorten({ html: "x".repeat(2000) })).toEqual({ html: `${"x".repeat(1500)}... (2,000 characters)` });
  });
  it("tells a no from an answer that never came", () => {
    expect(changeState("ok", 200)).toBe("done");
    expect(changeState("blocked", null)).toBe("blocked");
    expect(changeState("error", 422)).toBe("failed");
    expect(changeState("error", 503)).toBe("unclear");
  });
  it("reads as one line", () => {
    expect(changeLine({ id: "1", at: "", tool: "save_report", app: "OpenSEO", on: "prod", kind: "edit", state: "done", gist: "title: A", sent: {}, got: {}, error: null, workspaceSlug: "w" })).toBe('save_report in OpenSEO "prod" (title: A): done');
  });
});

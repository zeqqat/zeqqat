import { describe, expect, it } from "vitest";
import { findLoops, loopChoices, NO_PICKS } from "../../lib/loops/find";
import type { LoopCardData } from "../../lib/loops/pages";

const loop = (id: string, more: Partial<LoopCardData>) =>
  ({ id, name: id, description: "", kind: "growth", isPublic: false, needsYou: false, workspace: null, owner: { name: "Demo", slug: "demo", image: null, person: true }, apps: [], ...more }) as unknown as LoopCardData;
const all = [
  loop("Weekly posts", { description: "Checks which posts Google shows.", workspace: { id: "w1", name: "Marketing", href: "" }, apps: [{ slug: "openseo", name: "OpenSEO", logo: null }] }),
  loop("Uptime", { kind: "guard", isPublic: true, workspace: { id: "w2", name: "Engineering", href: "" } }),
  loop("Inbox", { kind: "goal", needsYou: true, workspace: { id: "w1", name: "Marketing", href: "" } }),
];
const names = (q: string, picks = {}) => findLoops(all, q, { ...NO_PICKS, ...picks }).map((c) => c.id);

describe("findLoops", () => {
  it("looks in the name, the text under it, the apps and the owner, every word", () => {
    expect(names("")).toHaveLength(3);
    expect(names("UPTIME")).toEqual(["Uptime"]);
    expect(names("google posts")).toEqual(["Weekly posts"]);
    expect(names("openseo")).toEqual(["Weekly posts"]);
    expect(names("@demo")).toHaveLength(3);
    expect(names("posts uptime")).toEqual([]);
  });
  it("adds up within a group and narrows between groups", () => {
    expect(names("", { ws: ["w1"] })).toEqual(["Weekly posts", "Inbox"]);
    expect(names("", { kind: ["goal", "guard"] })).toEqual(["Uptime", "Inbox"]);
    expect(names("", { kind: ["goal", "guard"], ws: ["w1"] })).toEqual(["Inbox"]);
    expect(names("", { seen: ["public"] })).toEqual(["Uptime"]);
    expect(names("", { needs: ["you"] })).toEqual(["Inbox"]);
  });
  it("offers each workspace once, and none where loops don't name one", () => {
    expect(loopChoices(all).ws).toEqual([["w2", "Engineering"], ["w1", "Marketing"]]);
    expect(loopChoices([loop("x", {})]).ws).toEqual([]);
    expect(loopChoices([loop("x", {})]).needs).toEqual([]);
  });
});

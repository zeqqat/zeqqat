import { describe, expect, it } from "vitest";
import { groupByApp } from "../../lib/app-groups";

describe("apps page grouping", () => {
  it("makes one group per app, keeping the order", () => {
    const cards = [
      { appSlug: "dokploy", id: "a" },
      { appSlug: "mine", id: "b" },
      { appSlug: "dokploy", id: "c" },
    ];
    expect(groupByApp(cards).map((g) => g.map((c) => c.id))).toEqual([["a", "c"], ["b"]]);
  });
});

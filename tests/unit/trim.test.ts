import { describe, expect, it } from "vitest";
import { cutText, pagedTool, trimResult } from "../../lib/trim";

const dep = (i: number) => ({ deploymentId: `d${i}`, createdAt: new Date(2026, 0, i + 1).toISOString() });

describe("cutText", () => {
  it("leaves short text alone", () => {
    expect(cutText("h\n", "abc", "project.all")).toBe("h\nabc");
  });
  it("names the paged tool when cutting", () => {
    const out = cutText("", "x".repeat(31000), "project.all");
    expect(out).toContain("[Cut at 8,000 of 31,000 characters. Use project.search with limit and offset for the rest.]");
  });
  it("gives general advice when no paged tool exists", () => {
    expect(cutText("", "x".repeat(9000), "settings.readTraefikConfig")).toContain("Ask for less");
  });
  it("finds paged twins", () => {
    expect(pagedTool("postgres.all")).toBe("postgres.search");
    expect(pagedTool("deployment.all")).toBeUndefined();
  });
});

describe("trimResult", () => {
  it("keeps the 3 newest application deployments and says how to get all", () => {
    const r = trimResult("@zeqqat/dokploy", "application.one", { applicationId: "a1", deployments: [0, 1, 2, 3, 4].map(dep) });
    expect((r.data as { deployments: { deploymentId: string }[] }).deployments.map((d) => d.deploymentId)).toEqual(["d4", "d3", "d2"]);
    expect(r.notes[0]).toContain('deployment.allByType with type "application" and id "a1"');
  });
  it("trims backup runs on database reads", () => {
    const r = trimResult("@zeqqat/dokploy", "postgres.one", { backups: [{ backupId: "b1", deployments: [0, 1, 2, 3].map(dep) }] });
    expect((r.data as { backups: { deployments: unknown[] }[] }).backups[0].deployments).toHaveLength(3);
    expect(r.notes[0]).toContain('type "backup" and id "b1"');
  });
  it("slims project.all to services by name and id", () => {
    const r = trimResult("@zeqqat/dokploy", "project.all", [
      { projectId: "p1", name: "analytics", description: "", organizationId: "o", env: "", projectTags: [],
        environments: [{ name: "production", environmentId: "e1", isDefault: true, applications: [], mariadb: [],
          postgres: [{ postgresId: "pg1", name: "db" }], compose: [{ composeId: "c1", name: "umami", composeStatus: "done" }] }] },
    ]);
    expect(r.data).toEqual([{ projectId: "p1", name: "analytics", environments: [{ name: "production", environmentId: "e1",
      services: [{ type: "compose", name: "umami", id: "c1", status: "done" }, { type: "postgres", name: "db", id: "pg1" }] }] }]);
    expect(r.notes[0]).toContain("project.one");
  });
  it("slims compose templates", () => {
    const r = trimResult("@zeqqat/dokploy", "compose.templates", [{ id: "t", name: "T", tags: ["x"], logo: "big", links: {} }]);
    expect(r.data).toEqual([{ id: "t", name: "T", tags: ["x"] }]);
  });
  it("leaves other integrations and small results alone", () => {
    const data = { deployments: [0, 1, 2, 3].map(dep) };
    expect(trimResult("@someone/else", "application.one", data).data).toBe(data);
    const small = { deployments: [dep(1)] };
    expect(trimResult("@zeqqat/dokploy", "compose.one", small)).toEqual({ data: small, notes: [] });
  });
});

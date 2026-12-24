import { describe, expect, it } from "vitest";
import { cutJson, cutText, cutTextEnds } from "../../lib/trim";
import { applyRules, explainError, pagedToolFor } from "../../lib/integration-rules";

const D = "@zeqqat/dokploy";
const dep = (i: number) => ({ deploymentId: `d${i}`, createdAt: new Date(2026, 0, i + 1).toISOString() });

describe("cutText", () => {
  it("leaves short text alone", () => {
    expect(cutText("h\n", "abc", "project.search")).toBe("h\nabc");
  });
  it("names the paged tool when cutting", () => {
    const out = cutText("", "x".repeat(31000), "project.search");
    expect(out).toContain("[Cut at 8,000 of 31,000 characters. Use project.search with limit and offset for the rest.]");
  });
  it("gives general advice when no paged tool exists", () => {
    expect(cutText("", "x".repeat(9000))).toContain("Ask for less");
  });
});

describe("cutJson", () => {
  // The shape of Coolify's list-applications: 12,000 characters per app,
  // most of it labels and the server the app runs on.
  const app = (name: string) => ({
    uuid: `u-${name}`,
    name,
    custom_labels: "dHJhZWZpay5lbmFibGU9dHJ1ZQ".repeat(180),
    description: null,
    destination: { id: 0, name: "coolify", server: { name: "localhost", proxy: { config: "x".repeat(4000) }, settings: Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`setting_${i}`, false])) } },
    fqdn: `https://${name}`,
    git_branch: "main",
    status: "running:healthy",
    manual_webhook_secret_github: "{{zq_secret_msy9ftr5c7ogihq8}}",
  });
  const read = (out: string) => JSON.parse(out.slice(0, out.indexOf("\n\n[")));

  it("leaves a short result alone", () => {
    expect(cutJson("h\n", [{ a: null }])).toBe('h\n[{"a":null}]');
  });

  it("keeps every item of a list whose first item alone is over the limit", () => {
    const out = cutJson("", [app("dev.example.com"), app("example.com")]);
    expect(read(out)).toMatchObject([
      { name: "dev.example.com", fqdn: "https://dev.example.com", status: "running:healthy", git_branch: "main" },
      { name: "example.com", fqdn: "https://example.com", status: "running:healthy", git_branch: "main" },
    ]);
    expect(out).toContain("[All 2 items are here, each shortened to fit");
    expect(out.length).toBeLessThan(8300);
  });

  it("finds the list inside an answer that counts it", () => {
    const out = cutJson("", { total_count: 3, workflow_runs: ["a", "b", "c"].map(app) });
    expect(read(out)).toMatchObject({ total_count: 3, workflow_runs: [{ name: "a" }, { name: "b" }, { name: "c" }] });
  });

  it("falls back to names and ids, then says how many items it left out", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => app(`app-${i}.example.com`));
    const forty = cutJson("", many(40));
    expect(read(forty)).toHaveLength(40);
    const out = cutJson("", many(400), "project.search");
    const shown = read(out).length;
    expect(shown).toBeGreaterThan(20);
    expect(out).toContain(`[Only the first ${shown} of 400 items are here`);
    expect(out).toContain("Use project.search with limit and offset for the rest.");
    expect(out.length).toBeLessThan(8400);
  });

  it("never cuts through a secret's handle", () => {
    const value = `${"x".repeat(190)}{{zq_secret_msy9ftr5c7ogihq8}}${"y".repeat(9000)}`;
    const [item] = read(cutJson("", [{ name: "a", env: value }, { name: "b", env: value }]));
    expect(item.env).toBe(`${"x".repeat(190)}...`);
  });

  it("cuts what isn't a list as before", () => {
    expect(cutJson("", { name: "a", body: "x".repeat(9000) })).toContain("[Cut at 8,000 of");
    expect(cutJson("", Array.from({ length: 9000 }, () => "ab"))).toContain("[Cut at 8,000 of");
  });
});

describe("Dokploy rules", () => {
  it("finds paged twins", () => {
    expect(pagedToolFor(D, "project.all")).toBe("project.search");
    expect(pagedToolFor(D, "postgres.all")).toBe("postgres.search");
    expect(pagedToolFor(D, "deployment.all")).toBeUndefined();
    expect(pagedToolFor("@someone/else", "project.all")).toBeUndefined();
  });
  it("keeps the 3 newest application deployments and says how to get all", () => {
    const r = applyRules(D, "application.one", { applicationId: "a1", deployments: [0, 1, 2, 3, 4].map(dep) });
    expect((r.data as { deployments: { deploymentId: string }[] }).deployments.map((d) => d.deploymentId)).toEqual(["d4", "d3", "d2"]);
    expect(r.notes[0]).toContain('deployment.allByType with type "application" and id "a1"');
  });
  it("trims backup runs on database reads", () => {
    const r = applyRules(D, "postgres.one", { backups: [{ backupId: "b1", deployments: [0, 1, 2, 3].map(dep) }] });
    expect((r.data as { backups: { deployments: unknown[] }[] }).backups[0].deployments).toHaveLength(3);
    expect(r.notes[0]).toContain('type "backup" and id "b1"');
  });
  it("slims project.all and puts status in plain words", () => {
    const r = applyRules(D, "project.all", [
      { projectId: "p1", name: "analytics", description: "", organizationId: "o", env: "", projectTags: [],
        environments: [{ name: "production", environmentId: "e1", isDefault: true, applications: [{ applicationId: "a1", name: "web", applicationStatus: "running" }], mariadb: [],
          postgres: [{ postgresId: "pg1", name: "db" }], compose: [{ composeId: "c1", name: "umami", composeStatus: "done" }] }] },
    ]);
    expect(r.data).toEqual([{ projectId: "p1", name: "analytics", environments: [{ name: "production", environmentId: "e1",
      services: [
        { type: "application", name: "web", id: "a1", status: "deploying" },
        { type: "compose", name: "umami", id: "c1", status: "deployed" },
        { type: "postgres", name: "db", id: "pg1" },
      ] }] }]);
    expect(r.notes[0]).toContain("project.one");
    expect(r.notes.join(" ")).toContain("Databases have no status here");
  });
  it("rewords Dokploy's status words in every result and explains them", () => {
    const r = applyRules(D, "application.one", { applicationId: "a1", applicationStatus: "running" });
    expect(r.data).toEqual({ applicationId: "a1", applicationStatus: "deploying" });
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]).toContain("deploying (in progress)");
    expect(applyRules(D, "server.all", [{ serverId: "s" }]).notes).toEqual([]);
  });
  it("rewords nested statuses and leaves other fields and unknown words alone", () => {
    const data = { project: { compose: [{ composeStatus: "done", status: "running" }, { composeStatus: "weird" }] } };
    expect(applyRules(D, "project.one", data).data).toEqual({
      project: { compose: [{ composeStatus: "deployed", status: "running" }, { composeStatus: "weird" }] },
    });
    const plain = { applicationId: "a1", name: "x" };
    expect(applyRules(D, "application.one", plain).data).toBe(plain);
  });
  it("slims compose templates", () => {
    const r = applyRules(D, "compose.templates", [{ id: "t", name: "T", tags: ["x"], logo: "big", links: {} }]);
    expect(r.data).toEqual([{ id: "t", name: "T", tags: ["x"] }]);
  });
  it("leaves other integrations and small results alone", () => {
    const data = { deployments: [0, 1, 2, 3].map(dep) };
    expect(applyRules("@someone/else", "application.one", data).data).toBe(data);
    const small = { deployments: [dep(1)] };
    expect(applyRules(D, "compose.one", small)).toEqual({ data: small, notes: [] });
  });
  it("explains logs of something with no container", () => {
    const body = { message: "No container or service found for: my-app-fvf7zj", code: "INTERNAL_SERVER_ERROR" };
    expect(explainError(D, "application.readLogs", 500, body)).toContain("This app has no running container");
    expect(explainError(D, "postgres.readLogs", 500, body)).toContain("This database has no running container");
    expect(explainError(D, "application.readLogs", 500, { message: "boom" })).toBeUndefined();
    expect(explainError("@someone/else", "application.readLogs", 500, body)).toBeUndefined();
  });
});

describe("cutTextEnds", () => {
  it("leaves short text alone", () => {
    expect(cutTextEnds("h\n", "abc")).toBe("h\nabc");
  });

  it("keeps the start and the end of a long log and says what it skipped", () => {
    const log = "setup line\n" + "x".repeat(20000) + "\nError: tests failed\n";
    const out = cutTextEnds("", log);
    expect(out.startsWith("setup line")).toBe(true);
    expect(out.endsWith("Error: tests failed\n")).toBe(true);
    expect(out).toContain("Skipped characters 1,500 to");
    expect(out.length).toBeLessThan(8300);
  });
});

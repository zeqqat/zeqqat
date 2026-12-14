import { describe, expect, it } from "vitest";

process.env.DATABASE_URL ??= "postgres://x@localhost/x";

const { localKinds, parseServers, runsCode } = await import("../../lib/local-servers");
const { cleanDeviceName, newUserCode, normalizeUserCode } = await import("../../lib/cli-login");
const { isLocalBaseUrl, localBaseUrl } = await import("../../lib/local-relay");

describe("tools that run code on someone's computer", () => {
  it("are spotted by name", () => {
    for (const n of ["execute_blender_code", "run_python", "shell", "exec", "eval_js", "run_command", "bash"]) {
      expect(runsCode(n), n).toBe(true);
    }
  });
  it("are spotted by description", () => {
    expect(runsCode("do_it", "Executes arbitrary Python code in Blender.")).toBe(true);
    expect(runsCode("go", "Run any shell command.")).toBe(true);
  });
  it("leave ordinary tools alone", () => {
    for (const n of ["get_scene_info", "get_object_info", "set_texture", "download_polyhaven_asset", "executive_summary"]) {
      expect(runsCode(n, "Get information about the scene."), n).toBe(false);
    }
  });
  it("are classified as delete, so no MCP URL allows them until someone does on purpose", () => {
    const kinds = localKinds([
      { name: "get_scene_info", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } },
      { name: "execute_blender_code", description: "Execute arbitrary Python code in Blender.", inputSchema: { type: "object" } },
    ]);
    expect(kinds.get_scene_info).toBe("read");
    expect(kinds.execute_blender_code).toMatchObject({ kind: "delete" });
  });
});

describe("what the CLI reports", () => {
  const tool = { name: "get_scene_info", inputSchema: { type: "object" } };
  it("takes a well-formed list", () => {
    const r = parseServers({ servers: [{ name: "blender", serverInfo: { name: "BlenderMCP", version: "1.0" }, tools: [tool] }] });
    expect("servers" in r && r.servers[0].tools[0].name).toBe("get_scene_info");
  });
  it("refuses bad names and shapes", () => {
    expect(parseServers({})).toHaveProperty("error");
    expect(parseServers({ servers: [{ name: "Bad Name", tools: [] }] })).toHaveProperty("error");
    expect(parseServers({ servers: [{ name: "../x", tools: [] }] })).toHaveProperty("error");
    expect(parseServers({ servers: [{ name: "ok", tools: "nope" }] })).toHaveProperty("error");
    expect(parseServers({ servers: Array.from({ length: 21 }, (_, i) => ({ name: `s${i}`, tools: [] })) })).toHaveProperty("error");
  });
});

describe("CLI sign-in codes", () => {
  it("read back the way they were typed", () => {
    const c = newUserCode();
    expect(c).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(normalizeUserCode(c.toLowerCase().replace("-", " "))).toBe(c);
  });
  it("refuse codes that can't be ours", () => {
    expect(normalizeUserCode("ABCD-EFG")).toBeNull();
    expect(normalizeUserCode("ABCD-EF0O")).toBeNull();
  });
  it("tidy the computer's name", () => {
    expect(cleanDeviceName("Gaita's <laptop>")).toBe("Gaitas laptop");
    expect(cleanDeviceName(42)).toBe("computer");
  });
});

describe("local instance addresses", () => {
  it("are recognisable and never look like a web address", () => {
    const u = localBaseUrl("My Laptop", "blender");
    expect(isLocalBaseUrl(u)).toBe(true);
    expect(isLocalBaseUrl("https://example.com")).toBe(false);
  });
});

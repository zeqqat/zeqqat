import { describe, expect, it } from "vitest";
import { aiCatalog, discoveryJson, serverCard } from "../../lib/ai-catalog";
import { APP_VERSION } from "../../lib/version";

// The rules registries and Chrome's Lighthouse check (ARD 1.0, sections 4
// and 5.1; the MCP Server Card schema).
describe("AI Catalog", () => {
  const { entries, specVersion, host } = aiCatalog();

  it("says its version and who runs it", () => {
    expect(specVersion).toBe("1.0");
    expect(host.displayName).toBe("Zeqqat");
  });

  it("gives every entry what discovery needs", () => {
    for (const e of entries) {
      expect(e.identifier).toMatch(/^urn:air:zeqqat\.com:[a-z0-9-]+:[a-z0-9-]+$/);
      expect(e.type).toMatch(/^application\/[a-z0-9.+-]+$/);
      expect(e.url).toMatch(/^https:\/\//);
      expect(e).not.toHaveProperty("data");
      expect(e.representativeQueries.length, e.identifier).toBeGreaterThanOrEqual(2);
      expect(e.representativeQueries.length, e.identifier).toBeLessThanOrEqual(5);
    }
    expect(new Set(entries.map((e) => e.identifier)).size).toBe(entries.length);
  });

  it("points at the Server Card with the same version", () => {
    const mcp = entries.find((e) => e.type === "application/mcp-server-card+json");
    expect(mcp?.url).toBe("https://zeqqat.com/mcp/server-card");
    expect(mcp?.version).toBe(serverCard().version);
  });
});

describe("MCP Server Card", () => {
  const card = serverCard();

  it("fits the schema's limits", () => {
    expect(card.name).toMatch(/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    expect(card.description.length).toBeLessThanOrEqual(100);
    expect(card.version).toBe(APP_VERSION);
  });

  it("offers the address everyone connects to, with no variables to fill in", () => {
    expect(card.remotes.map((r) => r.url)).toEqual(["https://zeqqat.com/mcp"]);
  });
});

describe("the answer", () => {
  const get = (tag?: string) => discoveryJson(new Request("https://zeqqat.com/mcp/server-card", { headers: tag ? { "if-none-match": tag } : {} }), serverCard(), "application/mcp-server-card+json");

  it("is a 304 for someone who already has it, weak tag or not", () => {
    const first = get();
    expect(first.status).toBe(200);
    const tag = first.headers.get("etag")!;
    expect(get(tag).status).toBe(304);
    expect(get(`W/${tag}`).status).toBe(304);
    expect(get('"old"').status).toBe(200);
  });
});

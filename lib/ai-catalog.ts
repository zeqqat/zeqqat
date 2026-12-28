import { createHash } from "node:crypto";
import server from "../server.json";
import { SITE_URL } from "./blog";
import { SERVER_CARD_PATH } from "./discovery-paths";
import { BUILT_IN } from "./mcp-directory";
import { SUPPORTED_LEGACY_VERSIONS, SUPPORTED_MODERN_VERSIONS } from "./mcp-versions";

// How an AI that has never heard of Zeqqat finds it: Agentic Resource
// Discovery 1.0 (github.com/ards-project/ard-spec). Registries crawl the
// catalog and match people's requests against `representativeQueries`, so
// those only name things Zeqqat does today.

const PUBLISHER = "zeqqat.com";

// MCP Server Card (github.com/modelcontextprotocol/experimental-ext-server-card).
// server.json is the MCP Registry's file: one name and version in both.
export function serverCard() {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
    name: server.name,
    title: server.title,
    description: server.description,
    version: server.version,
    websiteUrl: server.websiteUrl,
    repository: server.repository,
    icons: server.icons,
    remotes: [
      {
        type: "streamable-http",
        url: `${SITE_URL}/mcp`,
        supportedProtocolVersions: [...SUPPORTED_MODERN_VERSIONS, ...SUPPORTED_LEGACY_VERSIONS],
      },
    ],
  };
}

export function aiCatalog() {
  return {
    specVersion: "1.0",
    host: {
      displayName: "Zeqqat",
      identifier: PUBLISHER,
      documentationUrl: `${SITE_URL}/i/docs`,
      logoUrl: `${SITE_URL}/zeqqat-square-256.png`,
    },
    entries: [
      {
        identifier: `urn:air:${PUBLISHER}:zeqqat:mcp`,
        displayName: "Zeqqat",
        type: "application/mcp-server-card+json",
        url: `${SITE_URL}${SERVER_CARD_PATH}`,
        version: server.version,
        description: `One connection from your AI to your apps: ${BUILT_IN.map((a) => a.name).join(", ")}, or any app with an OpenAPI spec or an MCP server. You set what the AI may do, keys stay hidden and every call is logged.`,
        tags: ["mcp", "mcp-gateway", ...BUILT_IN.map((a) => a.slug)],
        representativeQueries: [
          "connect my AI to all my apps through one MCP server",
          "let my AI use my apps without giving it my API keys",
          "find out why my last deployment failed on Coolify or Dokploy",
          "show my website traffic from Umami or Google Analytics",
          "which searches bring people to my site in Search Console",
        ],
      },
      {
        identifier: `urn:air:${PUBLISHER}:zeqqat:skill`,
        displayName: "Using Zeqqat",
        type: "application/agent-skills+md",
        url: "https://raw.githubusercontent.com/zeqqat/zeqqat/main/plugin/skills/zeqqat/SKILL.md",
        description: "How an AI works through Zeqqat: find, describe and run a person's app tools, stay within their permissions, and move secrets without seeing them.",
        tags: ["mcp", "secrets", "permissions"],
        representativeQueries: [
          "how do I use the zeqqat MCP tools",
          "put a database password into an app's settings without the AI seeing it",
          "run a Zeqqat loop",
        ],
      },
    ],
  };
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET",
  "access-control-allow-headers": "Content-Type, If-None-Match",
  "access-control-expose-headers": "ETag",
};

// The card's spec asks for an ETag, so a registry checking again gets a 304.
export function discoveryJson(request: Request, body: unknown, type: string): Response {
  const text = JSON.stringify(body, null, 2);
  const etag = `"${createHash("sha256").update(text).digest("hex").slice(0, 16)}"`;
  const headers = { ...CORS, "content-type": type, "cache-control": "public, max-age=3600", etag };
  // A proxy that compresses turns the tag into a weak one (W/"...").
  const known = (request.headers.get("if-none-match") ?? "").split(",").map((t) => t.trim().replace(/^W\//, ""));
  if (known.includes(etag)) return new Response(null, { status: 304, headers });
  return new Response(text, { headers });
}

export function discoveryPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

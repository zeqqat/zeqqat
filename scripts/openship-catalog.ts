// Rebuilds catalog/openship/openapi.json from a running Openship. Openship
// publishes no OpenAPI file; its MCP server is the published list of routes
// it lets an AI reach, so the bundled catalog is that list, asked for with a
// full access token (a narrower one is shown fewer tools).
//
//   OPENSHIP_URL=http://localhost:4000 OPENSHIP_TOKEN=opsh_pat_... pnpm exec tsx scripts/openship-catalog.ts
//
// Then classify new tools in catalog/openship/kinds.json, update its
// specSha256 and the manifest's release, and run `pnpm test`.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { listMcpTools, mcpToolsToOpenApi, openMcpSession } from "../lib/mcp-proxy";
import { sha256 } from "../lib/catalog-import";

const MCP_PATH = "/api/mcp";

// get_projects_by_id -> projects; get_system_servers -> servers.
function tagOf(name: string) {
  const [, area, sub] = name.split("_");
  return area === "system" && sub ? sub : area;
}

async function main() {
  const base = process.env.OPENSHIP_URL?.replace(/\/+$/, "");
  const token = process.env.OPENSHIP_TOKEN;
  if (!base || !token) throw new Error("Set OPENSHIP_URL and OPENSHIP_TOKEN.");
  const session = await openMcpSession(`${base}${MCP_PATH}`, new Headers({ authorization: `Bearer ${token}` }));
  const tools = (await listMcpTools(session)).sort((a, b) => (a.name < b.name ? -1 : 1));
  const doc = mcpToolsToOpenApi(tools, {
    title: "Openship",
    version: "mcp",
    mcpPath: MCP_PATH,
    description: "The tools Openship's own MCP server publishes for AI agents, one per API route it opts in. Token and sign-in routes are never among them.",
  }) as { paths: Record<string, { post: Record<string, unknown> }> };
  for (const item of Object.values(doc.paths)) item.post.tags = [tagOf(item.post.operationId as string)];
  // One tool per line, so an update's diff shows which tools changed.
  const { paths, ...head } = doc;
  const lines = Object.entries(paths).map(([path, item]) => `${JSON.stringify(path)}: ${JSON.stringify(item)}`);
  const text = `${JSON.stringify(head).slice(0, -1)}, "paths": {\n${lines.join(",\n")}\n}}\n`;
  writeFileSync(join(__dirname, "../catalog/openship/openapi.json"), text);
  console.log(`${tools.length} tools, sha256 ${sha256(text)}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

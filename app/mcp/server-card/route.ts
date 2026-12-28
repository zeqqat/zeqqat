import { discoveryJson, discoveryPreflight, serverCard } from "../../../lib/ai-catalog";

// The MCP Server Card of zeqqat.com/mcp (lib/ai-catalog.ts).
export function GET(request: Request) {
  return discoveryJson(request, serverCard(), "application/mcp-server-card+json");
}
export const OPTIONS = discoveryPreflight;

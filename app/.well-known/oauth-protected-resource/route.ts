import { fixedResourceMetadata } from "../../../lib/fixed-mcp";

export const dynamic = "force-dynamic";

// Where an AI following the auth.md standard looks first when it only has
// the site's address: it points at the fixed MCP address, /mcp.
export function GET() {
  return Response.json(fixedResourceMetadata());
}

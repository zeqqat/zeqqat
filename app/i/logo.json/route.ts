import { logoManifest } from "../../../lib/logos";

export const dynamic = "force-static";

// Every logo file with its full address, for agents (the /i/logo page links
// here, and /llms.txt points to it).
export function GET() {
  return Response.json(logoManifest(), {
    headers: { "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" },
  });
}

import { authMd } from "../../lib/auth-md";
import { publicUrl } from "../../lib/env";

export const dynamic = "force-dynamic";

// What an AI reads to sign its person up and connect itself (lib/auth-md.ts).
export function GET() {
  return new Response(authMd(publicUrl().replace(/\/$/, "")), {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}

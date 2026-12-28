import { authMd, type AuthMdSetup } from "../../lib/auth-md";
import { publicUrl } from "../../lib/env";
import { awaitingSetupToken } from "../../lib/password-auth";
import { awaitingClaim } from "../../lib/seed-claim";
import { setupTokenPlace } from "../../lib/setup-token";

export const dynamic = "force-dynamic";

// What an AI reads to sign its person up and connect itself (lib/auth-md.ts).
// While nobody owns a self-hosted install, it also explains the setup token,
// so it isn't cached then.
export async function GET() {
  const setup: AuthMdSetup | null = (await awaitingClaim()) ? "claim" : (await awaitingSetupToken()) ? setupTokenPlace() : null;
  return new Response(authMd(publicUrl().replace(/\/$/, ""), setup), {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": setup ? "no-store" : "public, max-age=300" },
  });
}

import { registerClient, RegistrationError } from "../../../lib/oauth-register";
import { clientIp, rateLimit } from "../../../lib/rate-limit";

export const dynamic = "force-dynamic";

// RFC 7591 Dynamic Client Registration, for agents that don't do CIMD
// (Gemini, Perplexity and others). lib/oauth-register.ts has the rules.
export async function POST(request: Request) {
  if (!(await rateLimit(`register:${clientIp(request.headers)}`, 10, 60 * 60_000))) {
    return Response.json({ error: "rate_limited", error_description: "Too many registrations. Try again later." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_client_metadata", error_description: "The body must be JSON." }, { status: 400 });
  }
  try {
    const client = await registerClient(body);
    return Response.json(client, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (err) {
    if (err instanceof RegistrationError) {
      return Response.json({ error: err.code, error_description: err.message }, { status: 400 });
    }
    throw err;
  }
}

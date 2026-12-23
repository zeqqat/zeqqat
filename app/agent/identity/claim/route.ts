import { AgentSignupError, renewClaim } from "../../../../lib/agent-signup";
import { clientIp, rateLimit } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";

// A new code and link for a request whose first code ran out.
export async function POST(request: Request) {
  const headers = { "cache-control": "no-store" };
  if (!(await rateLimit(`agent-claim:${clientIp(request.headers)}`, 20, 60 * 60_000))) {
    return Response.json({ error: "rate_limited", error_description: "Too many requests. Try again later." }, { status: 429, headers });
  }
  const body = await request.json().catch(() => null);
  try {
    return Response.json(await renewClaim(body), { headers });
  } catch (err) {
    if (err instanceof AgentSignupError) return Response.json({ error: err.code, error_description: err.message }, { status: err.status, headers });
    throw err;
  }
}

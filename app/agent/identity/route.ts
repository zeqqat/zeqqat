import { AgentSignupError, registerAgent } from "../../../lib/agent-signup";
import { clientIp, rateLimit } from "../../../lib/rate-limit";

export const dynamic = "force-dynamic";

// An AI asks to connect for the person it works for (lib/agent-signup.ts).
// Nobody is signed in and anyone can call it, so it is limited per IP and
// says nothing about whether the email has an account.
export async function POST(request: Request) {
  const headers = { "cache-control": "no-store" };
  if (!(await rateLimit(`agent-identity:${clientIp(request.headers)}`, 20, 60 * 60_000))) {
    return Response.json({ error: "rate_limited", error_description: "Too many requests. Try again later." }, { status: 429, headers });
  }
  const body = await request.json().catch(() => null);
  try {
    return Response.json(await registerAgent(body), { headers });
  } catch (err) {
    if (err instanceof AgentSignupError) return Response.json({ error: err.code, error_description: err.message }, { status: err.status, headers });
    throw err;
  }
}

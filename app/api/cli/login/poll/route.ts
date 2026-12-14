import { pollLogin } from "../../../../../lib/cli-login";
import { clientIp, rateLimit } from "../../../../../lib/rate-limit";
import { publicUrl } from "../../../../../lib/env";

// The CLI polls here until the person approves its code at /oauth/device.
export async function POST(req: Request) {
  if (!(await rateLimit(`cli-login-poll:${clientIp(req.headers)}`, 120, 60_000))) {
    return Response.json({ status: "slow_down" }, { status: 429 });
  }
  let body: { deviceCode?: unknown; cliVersion?: unknown; platform?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  if (typeof body.deviceCode !== "string" || !body.deviceCode) return Response.json({ error: "deviceCode is required." }, { status: 400 });
  const answer = await pollLogin(body.deviceCode, {
    cliVersion: typeof body.cliVersion === "string" ? body.cliVersion : undefined,
    platform: typeof body.platform === "string" ? body.platform : undefined,
  });
  return Response.json(answer.status === "approved" ? { ...answer, url: publicUrl() } : answer, {
    headers: { "cache-control": "no-store" },
  });
}

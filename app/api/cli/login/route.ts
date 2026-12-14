import { cleanDeviceName, LOGIN_INTERVAL_S, LOGIN_TTL_MS, startLogin } from "../../../../lib/cli-login";
import { publicUrl } from "../../../../lib/env";
import { clientIp, rateLimit } from "../../../../lib/rate-limit";

// The Zeqqat CLI's `zeqqat login` starts here (lib/cli-login.ts).
export async function POST(req: Request) {
  if (!(await rateLimit(`cli-login:${clientIp(req.headers)}`, 10, 60_000))) {
    return Response.json({ error: "Too many sign-ins from here. Try again in a minute." }, { status: 429 });
  }
  let body: { name?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    // no body: the computer is called "computer"
  }
  const { deviceCode, userCode } = await startLogin(cleanDeviceName(body.name));
  const verificationUri = `${publicUrl().replace(/\/+$/, "")}/oauth/device`;
  return Response.json({
    deviceCode,
    userCode,
    verificationUri,
    verificationUriComplete: `${verificationUri}?code=${encodeURIComponent(userCode)}`,
    interval: LOGIN_INTERVAL_S,
    expiresIn: Math.round(LOGIN_TTL_MS / 1000),
  });
}

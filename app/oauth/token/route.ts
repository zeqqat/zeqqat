import { CLAIM_GRANT, exchangeAssertion, JWT_BEARER_GRANT, pollClaim } from "../../../lib/agent-signup";
import { exchangeAuthorizationCode, refreshAccessToken, OAuthError } from "../../../lib/oauth";
import { clientIp, rateLimit } from "../../../lib/rate-limit";

export const dynamic = "force-dynamic";

async function readParams(request: Request): Promise<Record<string, string>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await request.json();
    return typeof body === "object" && body ? (body as Record<string, string>) : {};
  }
  const form = await request.formData();
  return Object.fromEntries(form.entries()) as Record<string, string>;
}

export async function POST(request: Request) {
  const ip = clientIp(request.headers);
  const limited = () => Response.json({ error: "rate_limited" }, { status: 429 });
  if (!(await rateLimit(`token-all:${ip}`, 150, 60_000))) return limited();

  const params = await readParams(request);
  const grantType = params.grant_type;

  // An AI waiting for its person polls every 5 seconds, so polling only
  // counts towards the limit above: several AIs behind one address mustn't
  // use up the 30 that every other sign-in there needs.
  if (grantType !== CLAIM_GRANT && !(await rateLimit(`token:${ip}`, 30, 60_000))) return limited();

  try {
    if (grantType === "authorization_code") {
      const { code, client_id: clientId, redirect_uri: redirectUri, code_verifier: codeVerifier } = params;
      if (!code || !clientId || !redirectUri || !codeVerifier) {
        return Response.json({ error: "invalid_request" }, { status: 400 });
      }
      const tokens = await exchangeAuthorizationCode({ code, clientId, redirectUri, codeVerifier, resource: params.resource });
      return Response.json(tokens);
    }

    if (grantType === "refresh_token") {
      const { refresh_token: refreshToken, client_id: clientId } = params;
      if (!refreshToken || !clientId) {
        return Response.json({ error: "invalid_request" }, { status: 400 });
      }
      const tokens = await refreshAccessToken({ refreshToken, clientId });
      return Response.json(tokens);
    }

    if (grantType === CLAIM_GRANT) {
      return Response.json(await pollClaim(params.claim_token), { headers: { "cache-control": "no-store" } });
    }

    if (grantType === JWT_BEARER_GRANT) {
      if (typeof params.assertion !== "string" || !params.assertion) {
        return Response.json({ error: "invalid_request" }, { status: 400 });
      }
      const tokens = await exchangeAssertion({ assertion: params.assertion, resource: params.resource });
      return Response.json(tokens, { headers: { "cache-control": "no-store" } });
    }

    return Response.json({ error: "unsupported_grant_type" }, { status: 400 });
  } catch (err) {
    if (err instanceof OAuthError) {
      return Response.json({ error: err.code, error_description: err.message }, { status: 400 });
    }
    throw err;
  }
}

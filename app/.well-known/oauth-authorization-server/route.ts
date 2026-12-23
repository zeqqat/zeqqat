import { CLAIM_GRANT, JWT_BEARER_GRANT } from "../../../lib/agent-signup";
import { publicUrl } from "../../../lib/env";

export const dynamic = "force-dynamic";

// RFC 8414. Sign-in happens immediately when the user hits /oauth/authorize,
// matching the "Sign in when the browser opens" promise on the landing page
// (spec section 7's "OAuth metadata mode" note). `agent_auth` is the other
// way in: an AI that signs its person up from a prompt (lib/agent-signup.ts).
export async function GET() {
  const base = publicUrl();
  return Response.json({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    revocation_endpoint: `${base}/oauth/revoke`,
    registration_endpoint: `${base}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token", JWT_BEARER_GRANT, CLAIM_GRANT],
    code_challenge_methods_supported: ["S256"],
    // CIMD first, DCR (registration_endpoint) for clients that don't do
    // CIMD, like Gemini and Perplexity. Both conditions below must hold for
    // Claude to pick CIMD over DCR: the second because a CIMD client
    // authenticates as public (no secret) at the token endpoint, which is
    // true for every client here, registered ones included.
    client_id_metadata_document_supported: true,
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp"],
    agent_auth: {
      skill: `${base}/auth.md`,
      identity_endpoint: `${base}/agent/identity`,
      claim_endpoint: `${base}/agent/identity/claim`,
      identity_types_supported: ["service_auth"],
    },
  });
}

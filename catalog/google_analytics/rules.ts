// Zeqqat's custom logic for Google's APIs: Google Analytics
// (@zeqqat/google_analytics) and Search Console (@zeqqat/search_console).
// The engine that runs it is lib/integration-rules.ts.
//
// - explainError: Google's errors in plain words, with what to do next.

import type { IntegrationRules } from "../../lib/integration-rules";

type GoogleError = { error?: { status?: unknown; message?: unknown; details?: unknown } };

function parts(body: unknown) {
  const e = (body && typeof body === "object" ? (body as GoogleError).error : undefined) ?? {};
  const details = JSON.stringify(e.details ?? "");
  return { status: typeof e.status === "string" ? e.status : "", message: typeof e.message === "string" ? e.message : "", details };
}

export function googleRules(product: string, access: string): IntegrationRules {
  return {
    explainError(_tool, status, body) {
      const e = parts(body);
      if (status === 401) return `Google's sign-in for ${product} ran out or was revoked. Ask the user to sign in again in Zeqqat.`;
      if (status === 403 && (/SERVICE_DISABLED|has not been used in project|is disabled/i.test(e.message + e.details))) {
        return `The ${product} API isn't turned on in the Google Cloud project Zeqqat signs in with. The Zeqqat operator turns it on in Google Cloud's API Library.`;
      }
      if (status === 403 && /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient.*scope/i.test(e.status + e.message + e.details)) {
        return `This connection has ${access}, and this tool needs more. Do it in ${product} itself, or tell the user.`;
      }
      if (status === 403) {
        return `Google refused: ${e.message || "no access"}. The signed-in Google account may not have access to that ${product === "Google Analytics" ? "property" : "site"}.`;
      }
      if (status === 429) return "Google's quota for this API was reached. Wait a minute, then try again with fewer or smaller requests.";
      if (status === 400 && e.message) return `Google refused the request: ${e.message}`;
      return undefined;
    },
  };
}

export const googleAnalyticsRules = googleRules("Google Analytics", "read-only access to Google Analytics");

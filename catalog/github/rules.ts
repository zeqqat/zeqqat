// Zeqqat's custom logic for GitHub (@zeqqat/github). The engine that runs
// it is lib/integration-rules.ts.
//
// - explainError: GitHub's errors in plain words, with what to do next.

import type { IntegrationRules } from "../../lib/integration-rules";

function message(body: unknown): string {
  const m = body && typeof body === "object" ? (body as { message?: unknown }).message : undefined;
  return typeof m === "string" ? m : "";
}

export const githubRules: IntegrationRules = {
  explainError(_tool, status, body) {
    const m = message(body);
    if (status === 401) return "GitHub didn't accept the sign-in or token. Sign in again in Zeqqat, or replace the token.";
    if (status === 403 && /rate limit/i.test(m)) return `GitHub's rate limit was reached: ${m} Wait, then try again.`;
    if (status === 403 && /Resource not accessible/i.test(m)) {
      return "GitHub refused this for the connected account: the Zeqqat GitHub App lacks that permission, or isn't installed on this repository. The user can change which repositories it reaches on GitHub.";
    }
    if (status === 404) {
      return "GitHub answered 404. Either it doesn't exist, or the connection can't see it: GitHub says 404 for private repositories the Zeqqat GitHub App isn't installed on. Ask the user to add the repository on GitHub.";
    }
    if (status === 422 && m) return `GitHub refused the request: ${m}. Check the inputs with zeqqat_describe.`;
    return undefined;
  },
};

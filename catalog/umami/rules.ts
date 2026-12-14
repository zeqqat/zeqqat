// Zeqqat's custom logic for Umami (@zeqqat/umami). The engine that runs it
// is lib/integration-rules.ts.
//
// - explainError: Umami errors in plain words, with what to do next.

import type { IntegrationRules } from "../../lib/integration-rules";

// Umami refuses an API key on these (account security and admin pages:
// /api/auth, /api/2fa, /api/users, /api/admin, /api/me/password and
// /api/me/api-keys). They stay in the catalog, since a login token reaches
// them, but a call with an API key gets 403.
export const API_KEY_BLOCKED = new Set([
  "cancelTwoFactorSetup",
  "confirmTwoFactorSetup",
  "createMyApiKey",
  "createUser",
  "deleteAdminUsersUserId2fa",
  "deleteMyApiKey",
  "deleteUser",
  "disableTwoFactor",
  "getAdminTeams",
  "getAdminUsers",
  "getAdminUsersUserId2fa",
  "getAdminWebsites",
  "getMyApiKeys",
  "getSubscription",
  "getTwoFactorStatus",
  "getUser",
  "getUserTeams",
  "getUserWebsites",
  "initiateTwoFactorSetup",
  "login",
  "logout",
  "postAdmin2faGlobal",
  "postAdminTeamsTeamId2fa",
  "postAdminUsersUserId2fa",
  "sso",
  "updateMyPassword",
  "updateUser",
  "verify",
  "verifyTwoFactor",
]);

function explainError(tool: string, status: number): string | undefined {
  if (status === 401) {
    return "Umami didn't accept the API key: it was deleted or never worked. An owner can replace it on the instance's Manage tab (Umami: Settings, API keys).";
  }
  if (status === 403 && API_KEY_BLOCKED.has(tool)) {
    return `Umami never lets an API key call ${tool} (logins, two-factor, users, admin, passwords and API keys). Do it in Umami itself.`;
  }
  if (status === 403) {
    return "The Umami user behind this API key can't do that on this website or team. Check the user's role in Umami.";
  }
  return undefined;
}

export const umamiRules: IntegrationRules = { explainError };

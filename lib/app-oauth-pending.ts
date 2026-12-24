// The sign-in a browser started for an official app (lib/actions/app-oauth.ts),
// kept in a sealed cookie until the platform sends the person back.

import type { Next } from "./connect-place";
import { decryptCredential, encryptCredential } from "./crypto";

export type AppPendingSignIn = {
  state: string;
  verifier: string;
  userId: string;
  organizationId: string;
  workspaceId: string | null;
  // The form it started from (lib/connect-place.ts); older cookies lack it.
  next?: Next;
  alias: string;
  integrationId: string;
  appSlug: string;
  // Set when signing in again on this instance (lib/sign-in-again.ts), and
  // whether the person already said another account is fine.
  instanceId?: string;
  anyAccount?: boolean;
  redirectUri: string;
  at: number;
};

export const APP_PENDING_COOKIE = "zq_app_signin";
export const PENDING_MAX_AGE_S = 15 * 60;

export function sealAppPending(p: AppPendingSignIn): string {
  return Buffer.from(JSON.stringify(encryptCredential(JSON.stringify(p)))).toString("base64url");
}

export function openAppPending(raw: string | undefined): AppPendingSignIn | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(decryptCredential(JSON.parse(Buffer.from(raw, "base64url").toString()))) as AppPendingSignIn;
    if (Date.now() - p.at > PENDING_MAX_AGE_S * 1000) return null;
    return p;
  } catch {
    return null;
  }
}

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { edition } from "./edition";

// The setup token: a self-hosted install's first account (the owner) can
// only be made with it, so whoever finds a fresh address first can't take
// the install. ZEQQAT_SETUP_TOKEN sets it; without that, the install makes
// its own and prints it in its log on every start until someone owns it.
// Ignored once anyone exists, on zeqqat.com, and on an install made from
// zeqqat.com, which has its own claim token (lib/selfhost-seed.ts).

type Env = Record<string, string | undefined>;

export const SETUP_TOKEN_HEADER = "x-zeqqat-setup";
// Google, GitHub and email sign-in can't send a header, so the sign-in page
// keeps the checked token here for them (lib/actions/setup-token.ts).
export const SETUP_TOKEN_COOKIE = "zq_setup";

// "settings": in ZEQQAT_SETUP_TOKEN. "log": made here, printed in the log.
export type SetupTokenPlace = "settings" | "log";

export function setupTokenPlace(env: Env = process.env): SetupTokenPlace {
  // Empty counts as unset: compose files pass ${ZEQQAT_SETUP_TOKEN:-}.
  return env.ZEQQAT_SETUP_TOKEN?.trim() ? "settings" : "log";
}

export function setupToken(env: Env = process.env): string | null {
  if (edition() === "cloud") return null;
  return env.ZEQQAT_SETUP_TOKEN?.trim() || madeToken(env);
}

// Made from the install's own secrets, so it survives restarts and is the
// same on every replica with nothing to store. All of them go in: one left
// at its example value doesn't make the token guessable.
function madeToken(env: Env): string {
  const secrets = [env.BETTER_AUTH_SECRET, env.ZEQQAT_ENCRYPTION_KEY, env.DATABASE_URL].map((s) => s?.trim() ?? "");
  if (!secrets.some(Boolean)) {
    const g = globalThis as { zeqqatSetupToken?: string };
    return (g.zeqqatSetupToken ??= randomBytes(16).toString("hex"));
  }
  return createHmac("sha256", JSON.stringify(secrets)).update("zeqqat setup token v1").digest("hex").slice(0, 32);
}

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

export function setupTokenMatches(expected: string, given: string | null | undefined): boolean {
  const token = given?.trim();
  return !!token && timingSafeEqual(digest(expected), digest(token));
}

export function setupTokenCookie(headers: Headers | null | undefined): string | null {
  for (const part of headers?.get("cookie")?.split(";") ?? []) {
    const [name, ...value] = part.trim().split("=");
    if (name !== SETUP_TOKEN_COOKIE) continue;
    try {
      return decodeURIComponent(value.join("="));
    } catch {
      return null;
    }
  }
  return null;
}

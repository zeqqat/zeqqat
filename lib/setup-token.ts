import { createHash, timingSafeEqual } from "node:crypto";
import { edition } from "./edition";

// ZEQQAT_SETUP_TOKEN: when a self-hosted install sets it, its first account
// (the owner) can only be made with that token, so whoever finds a fresh
// address first can't take the install. Unset, the first person to open it
// makes the account, as before. Ignored once anyone exists, on zeqqat.com,
// and on an install made from zeqqat.com, which has its own claim token
// (lib/selfhost-seed.ts).

export const SETUP_TOKEN_HEADER = "x-zeqqat-setup";

// Empty counts as unset: compose files pass ${ZEQQAT_SETUP_TOKEN:-}.
export function setupToken(env: Record<string, string | undefined> = process.env): string | null {
  if (edition() === "cloud") return null;
  return env.ZEQQAT_SETUP_TOKEN?.trim() || null;
}

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

export function setupTokenMatches(expected: string, given: string | null | undefined): boolean {
  const token = given?.trim();
  return !!token && timingSafeEqual(digest(expected), digest(token));
}

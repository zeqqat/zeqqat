"use server";

import { cookies, headers } from "next/headers";
import { awaitingSetupToken } from "../password-auth";
import { clientIp, rateLimit } from "../rate-limit";
import { SETUP_TOKEN_COOKIE, setupToken, setupTokenMatches } from "../setup-token";

// The sign-in page of an install with no owner and no password sign-in:
// check the setup token and remember it for the Google, GitHub or email
// sign-in that follows, which checks it again (lib/auth.ts).
export async function enterSetupToken(token: string): Promise<{ ok: boolean; error?: string }> {
  const h = await headers();
  if (!(await rateLimit(`setup-token:${clientIp(h)}`, 10, 60_000))) return { ok: false, error: "Too many tries. Wait a minute and try again." };
  if (!(await awaitingSetupToken())) return { ok: true };
  const expected = setupToken();
  if (!expected || typeof token !== "string" || !setupTokenMatches(expected, token)) {
    return { ok: false, error: "That setup token isn't right. Check it and try again." };
  }
  (await cookies()).set(SETUP_TOKEN_COOKIE, expected, {
    httpOnly: true,
    sameSite: "lax",
    secure: h.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https",
    path: "/",
    maxAge: 60 * 60,
  });
  return { ok: true };
}

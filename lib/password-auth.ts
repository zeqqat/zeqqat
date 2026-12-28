import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { account, user } from "../db/schema";
import { findOpenInvite, hasOpenInviteFor } from "./invites";
import { claimAllowed, currentSeed } from "./seed-claim";
import { setupToken, setupTokenMatches } from "./setup-token";

// Password accounts on a self-hosted install. Nobody can sign themselves up
// except the very first person (who deployed it and owns it); everyone
// after joins through an invite link from an owner.

// True while the owner account still has to be made with the setup token.
export async function awaitingSetupToken(): Promise<boolean> {
  return !!setupToken() && !currentSeed() && (await hasNoUsers());
}

export async function hasNoUsers(): Promise<boolean> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(user);
  return (row?.n ?? 0) === 0;
}

// A fresh install made from zeqqat.com carries a seed: then the first
// account is only the one claimed with its link (lib/seed-claim.ts). Any
// other asks for its setup token (lib/setup-token.ts).
export async function passwordSignUpAllowed(
  email: string,
  inviteToken: string | null,
  claimToken: string | null = null,
  setup: string | null = null,
): Promise<boolean> {
  if (await hasNoUsers()) {
    const seed = currentSeed();
    if (seed) return claimAllowed(seed, email, claimToken);
    const expected = setupToken();
    return expected ? setupTokenMatches(expected, setup) : true;
  }
  if (!inviteToken) return false;
  const invite = await findOpenInvite(inviteToken);
  return !!invite && invite.email === email.trim().toLowerCase();
}

// Google, GitHub and email-code accounts on a self-hosted install follow
// the same rule, except the invite is matched by email: those sign-ins come
// back from the provider without the invite link's token. So the provider
// must vouch for the email, or anyone could claim an invite by putting that
// address on their own GitHub account. The first account
// of a seeded install is only the claimed one, which signs up with a
// password, so these routes can't take it. On any other
// install they need the setup token, kept in a cookie by the sign-in page.
export async function socialSignUpAllowed(email: string, emailVerified: boolean, setup: string | null = null): Promise<boolean> {
  if (await hasNoUsers()) {
    if (currentSeed()) return false;
    const expected = setupToken();
    return expected ? setupTokenMatches(expected, setup) : true;
  }
  return emailVerified && hasOpenInviteFor(email);
}

// The install's owner: its first account. Only they make password reset
// links for others, because a reset link is a way into that account.
export async function installOwnerId(): Promise<string | null> {
  const [row] = await db.select({ id: user.id }).from(user).orderBy(asc(user.createdAt)).limit(1);
  return row?.id ?? null;
}

export async function hasPassword(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .limit(1);
  return !!row;
}

// The balance in the top bar (components/BalancePill.tsx): what it says and
// when. It is the balance of the account in the path beside it, so inside an
// organization it is the organization's, never your own.

import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "../../db";
import { instance, integration, paidBalance, paidTopup } from "../../db/schema";
import { planFor } from "./products";
import { dollars, priceOf, STUDIO_SLUG, type PaidSettings } from "./settings";

export type BalancePill = {
  // quiet: never used here, so only a wallet and no number.
  // low: the next ordinary video may not be made.
  // adding: a payment Paystack is still working on.
  tone: "quiet" | "ok" | "low" | "adding";
  text: string | null;
  label: string;
  // Owners can add money; everyone else only looks.
  canAdd: boolean;
};

// The payment someone just came back from before Paystack was done with it
// (app/api/paid/paystack/return), kept in their browser for a while. A
// payment that was only started may have been given up, so the books alone
// can't tell.
export const TOPUP_COOKIE = "zq_topup";
export const TOPUP_COOKIE_SECONDS = 30 * 60;

export function pillFor(p: { account: string; owner: boolean; used: boolean; available: number; adding: number | null; low: number }): BalancePill | null {
  const canAdd = p.owner;
  const whose = `@${p.account}`;
  if (p.adding !== null) return { tone: "adding", text: `Adding $${p.adding / 1e6}`, label: `Waiting for Paystack to confirm the $${p.adding / 1e6} for ${whose}`, canAdd };
  if (!p.used) return p.owner ? { tone: "quiet", text: null, label: `Add money to ${whose}`, canAdd } : null;
  // The same number as the Balance page, apart from a fraction of a cent.
  const text = Math.abs(p.available) < 1000 ? "$0.00" : dollars(p.available);
  const low = p.available < p.low;
  return { tone: low ? "low" : "ok", text, label: `Balance of ${whose}: ${text}${low ? ", running low" : ""}${canAdd ? ". Add money" : ""}`, canAdd };
}

// What an ordinary video can cost at most: below it, work starts being refused.
export const lowUnder = (s: PaidSettings) => priceOf(planFor(s.provider, { kind: "video", prompt: "", quality: "standard", seconds: 8, shape: "16:9" }).most, s.provider, s.margin);

// The payment this browser came back from, when it is this account's.
export async function returnedTopup(organizationId: string): Promise<{ status: string; credit: number } | null> {
  const reference = (await cookies()).get(TOPUP_COOKIE)?.value;
  if (!reference) return null;
  const [t] = await db
    .select({ status: paidTopup.status, credit: paidTopup.credit })
    .from(paidTopup)
    .where(and(eq(paidTopup.reference, reference), eq(paidTopup.organizationId, organizationId)));
  return t ?? null;
}

export async function balancePill(acct: { organizationId: string; organizationSlug: string; orgRole: string }, s: PaidSettings): Promise<BalancePill | null> {
  const [[row], topup] = await Promise.all([db.select({ available: paidBalance.available }).from(paidBalance).where(eq(paidBalance.organizationId, acct.organizationId)), returnedTopup(acct.organizationId)]);
  let used = !!row;
  if (!used) {
    const [studio] = await db
      .select({ id: instance.id })
      .from(instance)
      .innerJoin(integration, eq(integration.id, instance.integrationId))
      .where(and(eq(instance.organizationId, acct.organizationId), eq(integration.slug, STUDIO_SLUG)))
      .limit(1);
    used = !!studio;
  }
  return pillFor({
    account: acct.organizationSlug,
    owner: acct.orgRole === "owner",
    used,
    available: row?.available ?? 0,
    adding: topup?.status === "started" ? topup.credit : null,
    low: lowUnder(s),
  });
}

// Putting money on a balance, paid on Paystack's own page: cards, and M-Pesa
// when it is charged in shillings. Zeqqat never sees a card or a phone number.
//
// Nothing Paystack sends here is believed. The webhook and the page people
// come back to only name a payment; Zeqqat then asks Paystack itself whether
// it was paid, how much and in what, and counts it once (lib/paid/ledger.ts).

import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { organization, paidTopup } from "../../db/schema";
import { publicUrl } from "../env";
import { newId } from "../id";
import { topupPaid, topupReversed } from "./ledger";
import { ADDRESS, micros, paid, paidFor, type PaidSettings } from "./settings";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

async function paystack(s: PaidSettings, method: "GET" | "POST", path: string, body?: unknown): Promise<Json | null> {
  const res = await fetch(new URL(path, ADDRESS.paystack()), {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${s.paystack.key}`, "content-type": "application/json", "user-agent": "Zeqqat" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: unknown = await res.json().catch(() => null);
  if (res.status === 404) return null;
  if (!res.ok || !isObj(data) || data.status !== true || !isObj(data.data)) throw new Error(`Paystack answered HTTP ${res.status}${isObj(data) ? `: ${String(data.message).slice(0, 200)}` : ""}`);
  return data.data;
}

// What `amount` dollars costs, in the currency's cents, rounded up.
export const toPay = (s: PaidSettings, amount: number) => Math.ceil(Math.round(amount * s.paystack.perDollar * 10_000) / 100);
export const payText = (s: PaidSettings, amount: number) => `${s.paystack.currency} ${(toPay(s, amount) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

// Starts a payment. Gives Paystack's page to send the person to.
export async function startTopup(p: { organizationId: string; account: string; userId: string; email: string; amount: number }): Promise<{ url: string } | { error: string }> {
  const s = paidFor(p.account);
  if (!s) return { error: "off" };
  if (!s.topups.includes(p.amount)) return { error: "amount" };
  const reference = `zq-${randomBytes(18).toString("hex")}`;
  const payAmount = toPay(s, p.amount);
  await db.insert(paidTopup).values({ id: newId(), organizationId: p.organizationId, userId: p.userId, reference, credit: micros(p.amount), payAmount, currency: s.paystack.currency, status: "started" });
  try {
    const d = await paystack(s, "POST", "/transaction/initialize", {
      email: p.email,
      amount: String(payAmount),
      currency: s.paystack.currency,
      reference,
      callback_url: `${publicUrl().replace(/\/+$/, "")}/api/paid/paystack/return`,
      channels: s.paystack.currency === "KES" ? ["card", "mobile_money"] : ["card"],
    });
    const url = new URL(String(d?.authorization_url));
    if (url.protocol !== "https:" || !(url.hostname === "paystack.com" || url.hostname.endsWith(".paystack.com"))) throw new Error("Paystack gave no page of its own");
    return { url: url.toString() };
  } catch (err) {
    console.error("[zeqqat] starting a payment failed:", err instanceof Error ? err.message : err);
    return { error: "paystack" };
  }
}

// `moving`: Paystack is still working on it, so it wasn't given up or refused.
export type Confirmed = { state: "unknown" } | { state: "paid" | "waiting" | "reversed" | "wrong"; account: string | null; moving?: boolean };

const MOVING = ["ongoing", "pending", "processing", "queued"];

// Asks Paystack about one of our payments and puts the answer in the books.
// Throws when Paystack can't be reached, so the webhook is sent again.
export async function confirmTopup(reference: string): Promise<Confirmed> {
  const s = paid();
  if (!s || !/^zq-[0-9a-f]{36}$/.test(reference)) return { state: "unknown" };
  const [t] = await db.select().from(paidTopup).where(eq(paidTopup.reference, reference));
  if (!t) return { state: "unknown" };
  const [org] = await db.select({ slug: organization.slug }).from(organization).where(eq(organization.id, t.organizationId));
  const account = org?.slug ?? null;
  const d = await paystack(s, "GET", `/transaction/verify/${encodeURIComponent(reference)}`);
  if (!d || d.reference !== reference) return { state: "waiting", account };
  if (d.status === "reversed") {
    await topupReversed(reference);
    return { state: "reversed", account };
  }
  if (d.status !== "success") return { state: t.status === "paid" ? "paid" : "waiting", account, moving: MOVING.includes(String(d.status)) };
  if (Number(d.amount) !== t.payAmount || d.currency !== t.currency) {
    console.error(`[zeqqat] payment ${reference} came with another amount or currency than asked for. Nothing was added.`);
    return { state: "wrong", account };
  }
  await topupPaid(reference);
  return { state: t.status === "reversed" ? "reversed" : "paid", account };
}

// The payment an event is about. Events about anything else are none of ours.
export function referenceIn(event: unknown): string {
  const d = isObj(event) && isObj(event.data) ? event.data : {};
  const t = isObj(d.transaction) ? d.transaction : {};
  return [d.transaction_reference, t.reference, d.reference].find((v): v is string => typeof v === "string" && v.startsWith("zq-")) ?? "";
}

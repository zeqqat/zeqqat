// Paid by Zeqqat: people put money on a balance and Zeqqat makes videos,
// images and voiceovers for it (@zeqqat/zeqqat_studio), on its own accounts
// with Vercel AI Gateway or OpenRouter. The other way stays as it is: anyone
// can connect their own account with those two instead.
//
// It is off until ZEQQAT_PAID=1 and every setting below is there. Nothing
// about it shows while it is off, so a self-hosted Zeqqat without it simply
// has no such app.

import { edition } from "../edition";

export const STUDIO_SLUG = "zeqqat_studio";
export const STUDIO_REF = `@zeqqat/${STUDIO_SLUG}`;

export type Provider = "vercel" | "openrouter";

export type PaidSettings = {
  provider: Provider;
  // The keys Zeqqat pays with. Read on the server only, never stored, logged
  // or shown. One for the provider in use; the other finishes work that was
  // started before a switch.
  keys: Partial<Record<Provider, string>>;
  // On top of what the provider takes, in percent.
  margin: number;
  // What can be put on a balance at once, in whole dollars.
  topups: number[];
  paystack: { key: string; currency: "USD" | "KES"; perDollar: number };
};

// What people can add at once, in dollars.
const DEFAULT_TOPUPS = "5,10,25,50";

// What the provider charges to put credits on Zeqqat's account with it, in
// percent. Part of what work costs, though its answers never count it.
const CREDIT_FEE: Record<Provider, number> = { openrouter: 5.5, vercel: 0 };

const env = (name: string) => (process.env[name] ?? "").trim();

// The settings, or which ones are missing or wrong, by name only.
export function readPaidSettings(): { settings: PaidSettings } | { wrong: string[] } {
  const wrong: string[] = [];
  const provider = (env("ZEQQAT_PAID_PROVIDER") || "openrouter") as Provider;
  if (provider !== "vercel" && provider !== "openrouter") wrong.push("ZEQQAT_PAID_PROVIDER (vercel or openrouter)");
  const keys: PaidSettings["keys"] = {};
  if (env("ZEQQAT_PAID_VERCEL_KEY")) keys.vercel = env("ZEQQAT_PAID_VERCEL_KEY");
  if (env("ZEQQAT_PAID_OPENROUTER_KEY")) keys.openrouter = env("ZEQQAT_PAID_OPENROUTER_KEY");
  if (provider === "vercel" && !keys.vercel) wrong.push("ZEQQAT_PAID_VERCEL_KEY");
  if (provider === "openrouter" && !keys.openrouter) wrong.push("ZEQQAT_PAID_OPENROUTER_KEY");

  // Never in the code: whoever runs this Zeqqat decides it.
  const margin = Number(env("ZEQQAT_PAID_MARGIN") || NaN);
  if (!(margin >= 0 && margin <= 1000)) wrong.push("ZEQQAT_PAID_MARGIN (percent)");
  const topups = (env("ZEQQAT_PAID_TOPUPS") || DEFAULT_TOPUPS).split(",").map(Number);
  if (!topups.every((n) => Number.isInteger(n) && n > 0 && n <= 10_000)) wrong.push("ZEQQAT_PAID_TOPUPS (whole dollars, such as 5,10,25)");

  const key = env("ZEQQAT_PAYSTACK_SECRET_KEY");
  if (!key) wrong.push("ZEQQAT_PAYSTACK_SECRET_KEY");
  // Play money would buy real videos.
  if (key.startsWith("sk_test_") && edition() === "cloud") wrong.push("ZEQQAT_PAYSTACK_SECRET_KEY (a live key: a test one takes no money)");
  const currency = env("ZEQQAT_PAYSTACK_CURRENCY") as "USD" | "KES";
  if (currency !== "USD" && currency !== "KES") wrong.push("ZEQQAT_PAYSTACK_CURRENCY (KES or USD)");
  const perDollar = currency === "USD" ? 1 : Number(env("ZEQQAT_PAYSTACK_PER_DOLLAR") || NaN);
  if (!(perDollar > 0 && perDollar < 100_000)) wrong.push("ZEQQAT_PAYSTACK_PER_DOLLAR (shillings for one dollar)");

  if (wrong.length) return { wrong };
  return { settings: { provider, keys, margin, topups, paystack: { key, currency, perDollar } } };
}

// The settings when paying Zeqqat is on, otherwise null.
export function paid(): PaidSettings | null {
  if (env("ZEQQAT_PAID") !== "1") return null;
  const r = readPaidSettings();
  return "settings" in r ? r.settings : null;
}

// The same for one account. While ZEQQAT_PAID_ACCOUNTS names some, only those
// see it and can pay, so the first real payment needn't be a stranger's.
// Without that list: everyone.
export function paidFor(account: string): PaidSettings | null {
  const only = env("ZEQQAT_PAID_ACCOUNTS");
  if (only && !only.split(",").some((a) => a.trim().toLowerCase() === account.toLowerCase())) return null;
  return paid();
}

// Where the services are. Tests point these at stand-ins.
export const ADDRESS = {
  vercel: () => env("ZEQQAT_PAID_VERCEL_URL") || "https://ai-gateway.vercel.sh",
  openrouter: () => env("ZEQQAT_PAID_OPENROUTER_URL") || "https://openrouter.ai",
  paystack: () => env("ZEQQAT_PAYSTACK_URL") || "https://api.paystack.co",
};

// ---------- money: millionths of a dollar ----------

export const micros = (dollars: number) => Math.round(dollars * 1e6);

// What a person pays for work that a provider took `cost` for: the fee on
// Zeqqat's credits there, then the margin. Never a fraction less.
export function priceOf(cost: number, provider: Provider, margin: number): number {
  return Math.ceil(Math.round(cost * (100 + CREDIT_FEE[provider]) * (100 + margin)) / 10_000);
}

export function dollars(m: number): string {
  const n = Math.abs(m) / 1e6;
  // Cents, and for less than ten cents as much as it takes to say something.
  const text = n === 0 || n >= 0.1 ? n.toFixed(2) : n >= 0.001 ? n.toFixed(4).replace(/0{1,2}$/, "") : null;
  return text === null ? "under $0.001" : `${m < 0 ? "-" : ""}$${text}`;
}

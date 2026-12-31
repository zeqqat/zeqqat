// Says in the server log, once at start, whether paying Zeqqat would work:
// every setting is there, and the keys are taken. It asks things that cost
// nothing, so whoever runs this Zeqqat finds a wrong key before a person
// paying does. It only looks: ZEQQAT_PAID alone switches it on (settings.ts).
// Never the keys themselves.

import { ADDRESS, paid, readPaidSettings, type PaidSettings } from "./settings";

async function get(url: URL, key: string): Promise<unknown> {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${key}`, "user-agent": "Zeqqat" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const dollarsOf = (n: unknown) => (Number.isFinite(Number(n)) ? `$${Number(n).toFixed(2)}` : "an unknown amount");

// What is left on Zeqqat's own account with who makes the work.
async function credit(s: PaidSettings): Promise<string> {
  const key = s.keys[s.provider] ?? "";
  if (s.provider === "vercel") {
    const a = (await get(new URL("/v1/credits", ADDRESS.vercel()), key)) as { balance?: unknown };
    return dollarsOf(a?.balance);
  }
  const a = (await get(new URL("/api/v1/credits", ADDRESS.openrouter()), key)) as { data?: { total_credits?: number; total_usage?: number } };
  return dollarsOf(Number(a?.data?.total_credits) - Number(a?.data?.total_usage));
}

export async function paidReadiness(): Promise<string[]> {
  if (!process.env.ZEQQAT_PAYSTACK_SECRET_KEY?.trim()) return [];
  const on = paid() !== null;
  const r = readPaidSettings();
  if ("wrong" in r) return [`paying Zeqqat is off, and these settings are missing or wrong: ${r.wrong.join("; ")}`];
  const s = r.settings;
  const only = process.env.ZEQQAT_PAID_ACCOUNTS?.trim();
  const why = (err: unknown) => (err instanceof Error ? err.message : "no answer");
  const [work, pay] = await Promise.all([
    credit(s).then((left) => `${s.provider} takes its key and has ${left} of credit`, (err) => `${s.provider} did NOT take its key (${why(err)})`),
    // How long a payment page stays open: a setting any key may read.
    get(new URL("/integration/payment_session_timeout", ADDRESS.paystack()), s.paystack.key).then(() => "Paystack takes its key", (err) => `Paystack did NOT take its key (${why(err)})`),
  ]);
  return [`paying Zeqqat is ${on ? `ON for ${only ? `only ${only}` : "everyone"}` : "off (ZEQQAT_PAID is not 1)"}, and every setting is there`, work, pay];
}

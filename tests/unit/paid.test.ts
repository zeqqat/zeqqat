import { afterEach, describe, expect, it, vi } from "vitest";
import { orderFrom, planFor } from "../../lib/paid/products";
import { paidReadiness } from "../../lib/paid/ready";
import { payText, referenceIn, toPay } from "../../lib/paid/paystack";
import { dollars, paid, paidFor, priceOf, readPaidSettings, type PaidSettings } from "../../lib/paid/settings";

const ON: Record<string, string> = {
  ZEQQAT_PAID: "1", ZEQQAT_PAID_ACCOUNTS: "", ZEQQAT_PAID_PROVIDER: "vercel", ZEQQAT_PAID_VERCEL_KEY: "k", ZEQQAT_PAID_OPENROUTER_KEY: "", ZEQQAT_PAID_MARGIN: "25", ZEQQAT_PAID_TOPUPS: "5, 10",
  ZEQQAT_PAYSTACK_SECRET_KEY: "sk_test_x", ZEQQAT_PAYSTACK_CURRENCY: "KES", ZEQQAT_PAYSTACK_PER_DOLLAR: "129.5", ZEQQAT_EDITION: "self-hosted",
};
const set = (more: Record<string, string> = {}) => Object.entries({ ...ON, ...more }).forEach(([k, v]) => vi.stubEnv(k, v));
afterEach(() => vi.unstubAllEnvs());

describe("paying Zeqqat", () => {
  it("is off unless it is switched on and everything is set", () => {
    set({ ZEQQAT_PAID: "" });
    expect(paid()).toBeNull();
    set();
    expect(paid()).toMatchObject({ provider: "vercel", margin: 25, topups: [5, 10] });
    for (const k of ["ZEQQAT_PAID_VERCEL_KEY", "ZEQQAT_PAID_MARGIN", "ZEQQAT_PAYSTACK_SECRET_KEY", "ZEQQAT_PAYSTACK_CURRENCY", "ZEQQAT_PAYSTACK_PER_DOLLAR"]) {
      set({ [k]: "" });
      expect(paid(), k).toBeNull();
      expect(JSON.stringify(readPaidSettings())).toContain(k);
    }
  });

  it("wants the key of the provider in use, and no play money on zeqqat.com", () => {
    set({ ZEQQAT_PAID_PROVIDER: "openrouter" });
    expect(paid()).toBeNull();
    set({ ZEQQAT_EDITION: "cloud" });
    expect(paid()).toBeNull();
    set({ ZEQQAT_EDITION: "cloud", ZEQQAT_PAYSTACK_SECRET_KEY: "sk_live_x" });
    expect(paid()).not.toBeNull();
  });

  it("starts with OpenRouter and four amounts, and takes others", () => {
    set({ ZEQQAT_PAID_PROVIDER: "", ZEQQAT_PAID_TOPUPS: "", ZEQQAT_PAID_OPENROUTER_KEY: "k" });
    expect(paid()).toMatchObject({ provider: "openrouter", topups: [5, 10, 25, 50] });
    set({ ZEQQAT_PAID_TOPUPS: "5,lots" });
    expect(paid()).toBeNull();
    set({ ZEQQAT_PAID_MARGIN: "0" });
    expect(paid()).toMatchObject({ margin: 0 });
    set({ ZEQQAT_PAID_MARGIN: "lots" });
    expect(paid()).toBeNull();
    set({ ZEQQAT_PAID_PROVIDER: "other" });
    expect(paid()).toBeNull();
  });

  it("can be kept to the accounts that are named", () => {
    set();
    expect(paidFor("bob")).not.toBeNull();
    set({ ZEQQAT_PAID_ACCOUNTS: "Ann, acme" });
    expect(["ann", "acme", "bob", ""].map((a) => paidFor(a) !== null)).toEqual([true, true, false, false]);
    // The list alone opens nothing.
    set({ ZEQQAT_PAID_ACCOUNTS: "ann", ZEQQAT_PAID: "" });
    expect(paidFor("ann")).toBeNull();
  });

  it("says at start whether it would work, without a key in sight", async () => {
    const ask = vi.fn(async (url: URL | string) => (String(url).includes("paystack") ? new Response("{}", { status: 401 }) : Response.json({ data: { total_credits: 20, total_usage: 7.5 } })));
    vi.stubGlobal("fetch", ask);
    set({ ZEQQAT_PAID: "", ZEQQAT_PAID_PROVIDER: "openrouter", ZEQQAT_PAID_OPENROUTER_KEY: "or-hush", ZEQQAT_PAYSTACK_SECRET_KEY: "sk_test_hush" });
    const text = (await paidReadiness()).join("\n");
    expect(text).toContain("is off");
    expect(text).toContain("$12.50 of credit");
    expect(text).toContain("Paystack did NOT take its key (HTTP 401)");
    expect(text).not.toContain("hush");
    set({ ZEQQAT_PAYSTACK_PER_DOLLAR: "" });
    expect((await paidReadiness()).join()).toContain("ZEQQAT_PAYSTACK_PER_DOLLAR");
    ask.mockClear();
    set({ ZEQQAT_PAYSTACK_SECRET_KEY: "" });
    expect(await paidReadiness()).toEqual([]);
    expect(ask).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("adds the credit fee and the margin, and never rounds them away", () => {
    expect(priceOf(40_000, "vercel", 50)).toBe(60_000);
    expect(priceOf(40_000, "openrouter", 50)).toBe(63_300);
    expect(priceOf(33_600, "vercel", 25)).toBe(42_000);
    expect(priceOf(1, "vercel", 25)).toBe(2);
    expect(priceOf(1_000, "vercel", 0)).toBe(1_000);
  });

  it("writes money plainly", () => {
    expect([2_000_000, 42_000, 0, -1_500_000, 150].map(dollars)).toEqual(["$2.00", "$0.042", "$0.00", "-$1.50", "under $0.001"]);
  });

  it("asks Paystack for whole cents of the currency", () => {
    set();
    const s = paid() as PaidSettings;
    expect(toPay(s, 5)).toBe(64_750);
    expect(payText(s, 10)).toBe("KES 1,295.00");
    expect(toPay({ ...s, paystack: { ...s.paystack, currency: "USD", perDollar: 1 } }, 25)).toBe(2_500);
  });

  it("finds our payment in an event, and nothing else's", () => {
    expect(referenceIn({ event: "charge.success", data: { reference: "zq-1" } })).toBe("zq-1");
    expect(referenceIn({ event: "refund.processed", data: { transaction_reference: "zq-2", reference: "x" } })).toBe("zq-2");
    expect(referenceIn({ event: "charge.success", data: { reference: "other" } })).toBe("");
    expect(referenceIn(null)).toBe("");
  });
});

describe("Zeqqat Studio", () => {
  it("takes results, not models", () => {
    expect(orderFrom("makeVideo", { prompt: "a boat", model: "any/model" })).toEqual({ kind: "video", prompt: "a boat", quality: "standard", seconds: 8, shape: "16:9" });
    expect(orderFrom("makeVoiceover", { text: "Habari", voice: "deep_man" })).toEqual({ kind: "voice", text: "Habari", voice: "deep_man" });
    expect(orderFrom("makeImage", { prompt: "a cat", images: ["https://x.test/a.png"], shape: "1:1" })).toMatchObject({ kind: "image", shape: "1:1" });
  });

  it.each([
    ["makeVideo", { prompt: " " }],
    ["makeVideo", { prompt: "a", seconds: 60 }],
    ["makeVideo", { prompt: "a", quality: "max" }],
    ["makeVideo", { prompt: "a", image: "data:image/png;base64,AA" }],
    ["makeImage", { prompt: "a", images: ["ftp://x.test/a.png"] }],
    ["makeImage", { prompt: "a", shape: "2:1" }],
    ["makeVoiceover", { text: "x".repeat(4001) }],
    ["makeVoiceover", { text: "a", voice: "someone" }],
  ])("refuses %s %o", (tool, inputs) => {
    expect(orderFrom(tool, inputs)).toHaveProperty("refuse");
  });

  it("sets aside what the provider's price list says", () => {
    const video = { kind: "video", prompt: "a", quality: "best", seconds: 8, shape: "16:9" } as const;
    expect(planFor("vercel", video)).toMatchObject({ model: "google/veo-3.1-generate-001", most: 3_200_000 });
    expect(planFor("openrouter", { ...video, quality: "standard" })).toMatchObject({ model: "google/veo-3.1-fast", most: 960_000 });
    expect(planFor("vercel", { kind: "voice", text: "x".repeat(1000), voice: "warm_woman" }).most).toBe(15_000);
  });
});

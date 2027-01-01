import { describe, expect, it } from "vitest";
import { lowUnder, pillFor } from "../../lib/paid/pill";
import type { PaidSettings } from "../../lib/paid/settings";

const say = (more: Partial<Parameters<typeof pillFor>[0]> = {}) => pillFor({ account: "acme", owner: true, used: true, available: 5_000_000, adding: null, low: 1_520_000, ...more });

describe("the balance in the top bar", () => {
  it("is a wallet with no number until it was used, and only for who can add money", () => {
    expect(say({ used: false, available: 0 })).toMatchObject({ tone: "quiet", text: null, canAdd: true });
    expect(say({ used: false, available: 0, owner: false })).toBeNull();
  });

  it("shows what the account has and names the account", () => {
    expect(say()).toMatchObject({ tone: "ok", text: "$5.00", label: "Balance of @acme: $5.00. Add money" });
    expect(say({ owner: false })).toMatchObject({ tone: "ok", text: "$5.00", label: "Balance of @acme: $5.00", canAdd: false });
  });

  it("stands out when the next video may not be made, at zero and below it", () => {
    expect(say({ available: 1_520_000 })!.tone).toBe("ok");
    expect(say({ available: 1_519_999 })).toMatchObject({ tone: "low", text: "$1.52" });
    expect(say({ available: 0 })).toMatchObject({ tone: "low", text: "$0.00" });
    expect(say({ available: 300 })).toMatchObject({ tone: "low", text: "$0.00" });
    expect(say({ available: -2_000_000 })).toMatchObject({ tone: "low", text: "-$2.00" });
  });

  it("says a payment is on its way, the first one too", () => {
    expect(say({ adding: 5_000_000 })).toMatchObject({ tone: "adding", text: "Adding $5" });
    expect(say({ used: false, available: 0, adding: 10_000_000 })).toMatchObject({ tone: "adding", text: "Adding $10" });
  });

  it("counts as low below the most an ordinary video can cost", () => {
    expect(lowUnder({ provider: "openrouter", margin: 50 } as PaidSettings)).toBe(1_519_200);
  });
});

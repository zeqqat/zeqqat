import { describe, expect, it } from "vitest";
import { affordable, tooLong, type Message } from "../../lib/loops/auto/chat";
import { levelModel, modelsIn, priceText, suggested } from "../../lib/loops/auto/models";
import { missedSince, nextAfter, whenFrom, whenIn, whenText, type When } from "../../lib/loops/auto/when";

const at = (iso: string) => new Date(iso);
const next = (w: When, tz: string, after: string) => nextAfter(w, tz, at(after)).toISOString();

describe("when a loop runs", () => {
  it("reads what a loop says in words", () => {
    expect(whenIn("Every Monday 9:00")).toEqual({ every: "day", days: [1], at: "9:00" });
    expect(whenIn("Every weekday at 7:30 am")).toEqual({ every: "day", days: [1, 2, 3, 4, 5], at: "7:30" });
    expect(whenIn("Tuesday and Friday, 6 pm")).toEqual({ every: "day", days: [2, 5], at: "18:00" });
    expect(whenIn("Daily 09:12")).toEqual({ every: "day", days: [], at: "9:12" });
    expect(whenIn("Every 6 hours")).toEqual({ every: "hours", hours: 6 });
    expect(whenIn("On the 15th of each month, 8:00")).toEqual({ every: "month", date: 15, at: "8:00" });
    expect(whenIn("After each deploy")).toBeNull();
    expect(whenIn(undefined)).toBeNull();
  });

  it("takes only real times", () => {
    expect(whenFrom({ every: "day", days: [1], at: "25:00" })).toBeNull();
    expect(whenFrom({ every: "month", date: 31, at: "9:00" })).toBeNull();
    expect(whenFrom({ every: "hours", hours: 5 })).toBeNull();
    expect(whenFrom({ every: "day", days: [0, 1, 2, 3, 4, 5, 6], at: "09:00" })).toEqual({ every: "day", days: [], at: "9:00" });
    expect(whenText({ every: "day", days: [1, 4], at: "9:00" })).toBe("Every Monday and Thursday 9:00");
    expect(whenText({ every: "month", date: 2, at: "9:00" })).toBe("Every month on the 2nd, 9:00");
  });

  it("finds the next time in the person's own zone", () => {
    const monday: When = { every: "day", days: [1], at: "9:00" };
    // Nairobi is three hours ahead. Jan 4 2027 is a Monday.
    expect(next(monday, "Africa/Nairobi", "2027-01-01T10:00:00Z")).toBe("2027-01-04T06:00:00.000Z");
    expect(next(monday, "Africa/Nairobi", "2027-01-04T06:00:00Z")).toBe("2027-01-11T06:00:00.000Z");
    expect(next({ every: "day", days: [], at: "0:30" }, "Africa/Nairobi", "2027-01-01T20:00:00Z")).toBe("2027-01-01T21:30:00.000Z");
    expect(next({ every: "month", date: 1, at: "9:00" }, "UTC", "2027-12-15T00:00:00Z")).toBe("2028-01-01T09:00:00.000Z");
    expect(next({ every: "hours", hours: 6 }, "UTC", "2027-01-01T06:00:00Z")).toBe("2027-01-01T12:00:00.000Z");
  });

  it("keeps the time on the clock when the clocks change", () => {
    const nine: When = { every: "day", days: [], at: "9:00" };
    // New York goes forward on March 14 2027 and back on November 7.
    expect(next(nine, "America/New_York", "2027-03-13T15:00:00Z")).toBe("2027-03-14T13:00:00.000Z");
    expect(next(nine, "America/New_York", "2027-11-06T14:00:00Z")).toBe("2027-11-07T14:00:00.000Z");
    // 2:30 doesn't exist that night, and 1:30 comes twice in autumn.
    const skipped = next({ every: "day", days: [], at: "2:30" }, "America/New_York", "2027-03-14T05:00:00Z");
    expect(skipped).toBe("2027-03-14T07:30:00.000Z");
    const twice: When = { every: "day", days: [], at: "1:30" };
    const first = nextAfter(twice, "America/New_York", at("2027-11-07T04:00:00Z"));
    expect(nextAfter(twice, "America/New_York", first).toISOString()).toBe("2027-11-08T06:30:00.000Z");
  });

  it("counts the times that went by", () => {
    const hourly: When = { every: "hours", hours: 1 };
    expect(missedSince(hourly, "UTC", at("2027-01-01T06:00:00Z"), at("2027-01-01T06:20:00Z"))).toBe(0);
    expect(missedSince(hourly, "UTC", at("2027-01-01T06:00:00Z"), at("2027-01-01T09:20:00Z"))).toBe(3);
  });
});

const row = (id: string, prompt: string, completion: string, more: object = {}) => ({ id, name: `Maker: ${id}`, context_length: 100_000, created: 1, supported_parameters: ["tools"], pricing: { prompt, completion }, ...more });

describe("the models a lap can run on", () => {
  const list = modelsIn({
    data: [
      row("deepseek/deepseek-v4-flash", "0.0000002", "0.0000008"),
      row("deepseek/deepseek-v4.1-flash", "0.00000015", "0.0000006", { created: 9 }),
      row("deepseek/deepseek-v4.1-flash:free", "0", "0", { created: 10 }),
      row("anthropic/claude-sonnet-9", "0.000002", "0.00001"),
      row("anthropic/claude-sonnet-9:batch", "0.000001", "0.000005"),
      row("openrouter/auto", "-1", "-1"),
      row("some/model-without-tools", "0", "0", { supported_parameters: ["max_tokens"] }),
      { id: 7 },
    ],
  });

  it("leaves out those it can't use or can't price", () => {
    expect(list.map((m) => m.id)).toEqual(["deepseek/deepseek-v4-flash", "deepseek/deepseek-v4.1-flash", "deepseek/deepseek-v4.1-flash:free", "anthropic/claude-sonnet-9"]);
    expect(modelsIn(null)).toEqual([]);
  });

  it("suggests the newest of each family", () => {
    expect(suggested(list).map((m) => m.id)).toEqual(["deepseek/deepseek-v4.1-flash", "anthropic/claude-sonnet-9"]);
    expect(levelModel(list, "light")?.id).toBe("deepseek/deepseek-v4.1-flash");
    expect(levelModel(list, "strong")?.id).toBe("anthropic/claude-sonnet-9");
    expect(levelModel(list, "deepseek/deepseek-v4-flash")).toBeNull();
    expect(priceText(list[1])).toBe("$0.15 in, $0.60 out per million tokens");
  });

  it("never lets a question cost more than what is left", () => {
    const sonnet = list[3];
    const ask: Message[] = [{ role: "user", content: "x".repeat(30_000) }];
    const fits = affordable(sonnet, ask, [], 500_000)!;
    expect(fits.maxTokens).toBe(8_000);
    expect(fits.most).toBeGreaterThanOrEqual((30_000 / 4) * sonnet.in + 8_000 * sonnet.out);
    const tight = affordable(sonnet, ask, [], 50_000)!;
    expect(tight.maxTokens).toBeLessThan(8_000);
    expect(tight.most).toBeLessThanOrEqual(50_000);
    expect(affordable(sonnet, ask, [], 20_000)).toBeNull();
    expect(affordable(list[2], ask, [], 0)).toEqual({ maxTokens: 8_000, most: 0 });
    expect(tooLong(sonnet, ask, [])).toBe(false);
    expect(tooLong({ ...sonnet, context: 10_000 }, ask, [])).toBe(true);
  });
});

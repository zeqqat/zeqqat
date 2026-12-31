import { describe, expect, it } from "vitest";
import { accountLine } from "../../lib/account-line";

const as = (name: string) => ({ name, image: null });

describe("accountLine", () => {
  it("is the account alone where everyone has the same address", () => {
    expect(accountLine("youtube.googleapis.com", as("Ann's kitchen (@annskitchen)"))).toBe("Ann's kitchen (@annskitchen)");
    expect(accountLine("api.github.com", as("Ann (@ann)"))).toBe("Ann (@ann)");
  });
  it("adds the address of someone's own server", () => {
    expect(accountLine("coolify.example.com", as("Root Team"))).toBe("Root Team on coolify.example.com");
    expect(accountLine("coolify.example.com", null)).toBe("coolify.example.com");
  });
  it("says nothing when there is nothing to tell connections apart", () => {
    expect(accountLine("openrouter.ai", null)).toBeNull();
  });
});

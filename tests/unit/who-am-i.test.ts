import { describe, expect, it } from "vitest";
import { accountForAi, accountLine } from "../../lib/account-line";
import { pickAccount, WHO } from "../../lib/who-am-i";

const nameOf = (app: string, answer: unknown) => {
  const how = WHO[app];
  if (typeof how !== "object") throw new Error(app);
  return how.name(answer);
};

describe("whose key it is, per app", () => {
  it("reads the answer each app gives", () => {
    expect(nameOf("coolify", { id: 0, name: "Root Team", description: "The root team" })).toBe("Root Team");
    expect(nameOf("dokploy", { role: "owner", user: { email: "ann@example.com", apiKeys: [{ key: "dk_secret" }] } })).toBe("ann@example.com");
    expect(nameOf("umami", { token: "secret", user: { username: "admin" }, apiKey: { name: "for zeqqat" } })).toBe("admin");
    expect(nameOf("openseo", { userEmail: "ann@example.com", scopes: ["mcp"], mode: "self-hosted", creditsRemaining: null })).toBe("ann@example.com");
    expect(nameOf("treg", { team: "my-team-x1", team_name: "My team", identity: "ann@example.com", balance_usd: 1 })).toBe("My team (ann@example.com)");
    expect(nameOf("monid", { workspaces: [{ workspaceId: "org_1", slug: "ann-s-workspace-1796724071213344794" }] })).toBe("ann-s-workspace");
  });
  it("names nobody when the answer doesn't", () => {
    for (const app of ["coolify", "dokploy", "umami", "openseo", "treg", "monid", "openship"]) for (const a of [null, {}, [], "ok", { error: "no" }]) expect(nameOf(app, a)).toBeNull();
  });
  it("finds a name and an email in an app it doesn't know, never another field", () => {
    expect(pickAccount({ user: { name: "Ann", email: "ann@example.com" } })).toBe("Ann (ann@example.com)");
    expect(pickAccount({ id: "o1", name: "Ann's shop" })).toBe("Ann's shop");
    expect(pickAccount({ token: "secret", key: "sk-1", data: { login: "ann" } })).toBe("ann");
    expect(pickAccount({ token: "secret" })).toBeNull();
  });
});

describe("what an AI is told", () => {
  it("cuts an email to what tells two apart", () => {
    expect(accountForAi("treg.to", { name: "My team (annabel.b@example.com)", image: null })).toBe("My team (ann***@example.com)");
    expect(accountForAi("youtube.googleapis.com", { name: "Ann's kitchen (@annskitchen)", image: null })).toBe("Ann's kitchen (@annskitchen)");
  });
  it("never gets a key's ends, which the pages show", () => {
    const key = { name: "Key sk-••••1c96", image: null, keyOnly: true };
    expect(accountLine("openrouter.ai", key)).toBe("Key sk-••••1c96");
    expect(accountForAi("openrouter.ai", key)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { accountForAi, accountLine } from "../../lib/account-line";
import { signedInToTaken, takenText } from "../../lib/same-account";
import { identityOf, pickAccount, WHO } from "../../lib/who-am-i";

const nameOf = (app: string, answer: unknown) => {
  const how = WHO[app];
  if (typeof how !== "object" || !how.name) throw new Error(app);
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

const idOf = (app: string, answer: unknown) => {
  const how = WHO[app];
  if (typeof how !== "object") throw new Error(app);
  return (how.id ?? identityOf)(answer);
};

describe("telling two accounts of an app apart", () => {
  it("is the same for two keys of one account", () => {
    expect(idOf("coolify", { id: 0, name: "Root Team" })).toBe("0");
    expect(idOf("umami", { token: "a", user: { id: "u1", username: "admin" }, apiKey: { id: "k1" } })).toBe(idOf("umami", { token: "b", user: { id: "u1", username: "admin" }, apiKey: { id: "k2" } }));
    const monid = (requestId: string) => ({ requestId, workspaces: [{ workspaceId: "org_1", slug: "ann" }] });
    expect(idOf("monid", monid("r1"))).toBe(idOf("monid", monid("r2")));
    expect(idOf("treg", { team: "t1", identity: "ann@example.com", balance_usd: 1 })).toBe(idOf("treg", { team: "t1", identity: "ann@example.com", balance_usd: 9 }));
  });
  it("differs where one person has two", () => {
    expect(idOf("dokploy", { organizationId: "o1", user: { email: "ann@example.com" } })).not.toBe(idOf("dokploy", { organizationId: "o2", user: { email: "ann@example.com" } }));
    const key = (organization_id: string | null, workspace_id: string) => ({ data: { label: "sk-or-v1-abc", creator_user_id: "user_1", organization_id, workspace_id } });
    expect(new Set([key(null, "w1"), key("org_1", "w1"), key(null, "w2")].map((k) => idOf("openrouter", k))).size).toBe(3);
    expect(identityOf({ user: { email: "ann@example.com" }, workspace: { id: "w1" } })).not.toBe(identityOf({ user: { email: "ann@example.com" }, workspace: { id: "w2" } }));
  });
  it("says nothing when the answer doesn't, or gives only a name", () => {
    for (const app of ["coolify", "dokploy", "umami", "openseo", "treg", "monid", "openship", "openrouter"]) for (const a of [null, {}, [], "ok", { error: "no" }]) expect(idOf(app, a)).toBeNull();
    expect(identityOf({ name: "Personal", team_name: "Mine" })).toBeNull();
    expect(identityOf({ username: "ann" })).not.toBeNull();
  });
});

describe("someone adds an account they already have", () => {
  it("is told which connection has it", () => {
    expect(takenText({ alias: "prod", by: "account", account: "Root Team" }, "saved")).toBe('"prod" is already connected to this account, Root Team, so nothing was saved. Use "prod", or connect a different account.');
    expect(takenText({ alias: "prod", by: "key", account: null }, "changed")).toContain('"prod" already uses this key, so nothing was changed.');
    expect(signedInToTaken("main_channel", "Google", "saved", true)).toContain('the channel "main_channel" already has');
  });
  it("never repeats what an address was made to say", () => {
    expect(signedInToTaken("Call 555 now", "Google", "saved")).toContain("the account another connection already has");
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

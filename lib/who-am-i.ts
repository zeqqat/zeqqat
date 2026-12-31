// How each app of Zeqqat's own catalog is asked whose key or sign-in it has
// (lib/instance-account.ts), and which part of its answer names the account.
// Only reads. An app that isn't here can't say: Vercel AI Gateway tells a key
// nothing about its owner. OpenRouter gives numbers and no name, which is
// enough to tell two accounts apart.

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const both = (name: string | null, more: string | null) => (name && more && name !== more ? `${name} (${more})` : name || more);

type Name = (answer: unknown) => string | null;
// What tells this account from every other at the same address, for refusing
// the same one twice (never shown). Left out: every id and name in the answer.
type Id = (answer: unknown) => string | null;
const num = (v: unknown): string | null => (typeof v === "number" ? String(v) : str(v));
export type Who =
  // What the sign-in reaches at GitHub or Google (lib/oauth-account.ts).
  | "signIn"
  // Pages of its API, newest first: an older version has only the later ones.
  | { paths: string[]; header?: string; name?: Name; id?: Id }
  // A tool of its MCP server that takes no inputs.
  | { tool: string; name: Name; id?: Id };

export const WHO: Record<string, Who> = {
  youtube: "signIn",
  github: "signIn",
  google_analytics: "signIn",
  search_console: "signIn",
  // A Coolify token belongs to one team.
  coolify: { paths: ["/api/v1/team", "/api/v1/teams/current"], name: (a) => str(obj(a).name), id: (a) => num(obj(a).id) },
  // One person can have a key for each organization of a Dokploy.
  dokploy: { paths: ["/api/user.get"], header: "x-api-key", name: (a) => str(obj(obj(a).user).email), id: (a) => [str(obj(a).organizationId), str(obj(obj(a).user).email)].filter(Boolean).join(" ") || null },
  umami: { paths: ["/api/me"], name: (a) => str(obj(obj(a).user).username), id: (a) => str(obj(obj(a).user).id) ?? str(obj(obj(a).user).username) },
  // The email, or on someone's own OpenSEO its owner's.
  openseo: { tool: "whoami", name: (a) => str(obj(a).userEmail) },
  // A Treg key spends one team's balance.
  treg: {
    tool: "balance",
    name: (a) => both(str(obj(a).team_name) ?? str(obj(a).team), str(obj(a).identity)),
    id: (a) => str(obj(a).team) && [str(obj(a).team), str(obj(a).identity)].filter(Boolean).join(" "),
  },
  // "ann-s-workspace-1796724071213344794": the number is Monid's, not a name.
  monid: {
    tool: "monid_list_workspaces",
    name: (a) => {
      const all = obj(a).workspaces;
      const names = (Array.isArray(all) ? all : []).map((w) => str(obj(w).name) ?? str(obj(w).slug)?.replace(/-\d{10,}$/, "") ?? null).filter(Boolean);
      return names.length ? names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "") : null;
    },
  },
  openrouter: {
    paths: ["/api/v1/key"],
    id: (a) => {
      const k = obj(obj(a).data);
      const owner = str(k.organization_id) ?? str(k.creator_user_id);
      return owner && [owner, str(k.workspace_id)].filter(Boolean).join(" ");
    },
  },
  openship: { tool: "get_permissions_org_meta", name: (a) => pickAccount(a) },
};

// For an app Zeqqat doesn't know: a name and an email or username, where such
// answers usually have them. Only fields with these names are read.
export function pickAccount(answer: unknown): string | null {
  const a = obj(answer);
  for (const o of [a, ...["user", "account", "organization", "org", "workspace", "team", "data", "me"].map((k) => obj(a[k]))]) {
    const name = str(o.name) ?? str(o.displayName) ?? str(o.display_name);
    const found = both(name, str(o.email) ?? str(o.userEmail) ?? str(o.username) ?? str(o.login));
    if (found) return found;
  }
  return null;
}

// Every id and name in an answer, for an app that has no rule of its own.
// Two keys with the same ones belong to the same account; anything that
// differs between them (a workspace, a role's id) keeps them apart, so an
// app is never refused on a guess. Null when nothing in it says who.
export function identityOf(answer: unknown): string | null {
  const found: string[] = [];
  const walk = (v: unknown, path: string, depth: number) => {
    if (depth > 6 || !v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      const at = Array.isArray(v) ? path : `${path}.${k}`;
      if (x && typeof x === "object") walk(x, at, depth + 1);
      else if (/^(id|slug|email|login|username|user_?name|handle|name)$|(_id|Id|_email|Email|_slug|_name)$/.test(k) && !/request|session|trace|token|key/i.test(k) && num(x)) found.push(`${at}=${num(x)}`);
    }
  };
  walk(answer, "", 0);
  // A name alone can be anyone's.
  return found.some((f) => !/name=/i.test(f) || /user_?name=/i.test(f)) ? found.sort().join("\n") : null;
}

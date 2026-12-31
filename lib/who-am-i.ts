// How each app of Zeqqat's own catalog is asked whose key or sign-in it has
// (lib/instance-account.ts), and which part of its answer names the account.
// Only reads. An app that isn't here can't say: OpenRouter and Vercel AI
// Gateway tell a key nothing about its owner.

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const both = (name: string | null, more: string | null) => (name && more && name !== more ? `${name} (${more})` : name || more);

type Name = (answer: unknown) => string | null;
export type Who =
  // What the sign-in reaches at GitHub or Google (lib/oauth-account.ts).
  | "signIn"
  // Pages of its API, newest first: an older version has only the later ones.
  | { paths: string[]; header?: string; name: Name }
  // A tool of its MCP server that takes no inputs.
  | { tool: string; name: Name };

export const WHO: Record<string, Who> = {
  youtube: "signIn",
  github: "signIn",
  google_analytics: "signIn",
  search_console: "signIn",
  // A Coolify token belongs to one team.
  coolify: { paths: ["/api/v1/team", "/api/v1/teams/current"], name: (a) => str(obj(a).name) },
  dokploy: { paths: ["/api/user.get"], header: "x-api-key", name: (a) => str(obj(obj(a).user).email) },
  umami: { paths: ["/api/me"], name: (a) => str(obj(obj(a).user).username) },
  // The email, or on someone's own OpenSEO its owner's.
  openseo: { tool: "whoami", name: (a) => str(obj(a).userEmail) },
  // A Treg key spends one team's balance.
  treg: { tool: "balance", name: (a) => both(str(obj(a).team_name) ?? str(obj(a).team), str(obj(a).identity)) },
  // "ann-s-workspace-1796724071213344794": the number is Monid's, not a name.
  monid: {
    tool: "monid_list_workspaces",
    name: (a) => {
      const all = obj(a).workspaces;
      const names = (Array.isArray(all) ? all : []).map((w) => str(obj(w).name) ?? str(obj(w).slug)?.replace(/-\d{10,}$/, "") ?? null).filter(Boolean);
      return names.length ? names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "") : null;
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

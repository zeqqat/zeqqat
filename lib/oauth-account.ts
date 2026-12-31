// Which account a GitHub or Google sign-in belongs to, as far as the
// access Zeqqat already asks for can tell. Signing in again on an instance
// (lib/sign-in-again.ts) compares it with the account used before, so a
// different one never slips in under the same name, policies and loops.
//
// GitHub says who the token belongs to. Google doesn't without asking for
// more access, so what the sign-in reaches stands in for it: the Analytics
// accounts or Search Console sites it lists.

type Json = Record<string, unknown>;

// A Google sign-in for Analytics or Search Console doesn't say whose it is, so
// what it reaches names it: the first few, then a count.
const reaches = (names: string[]) => (names.length ? names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "") : undefined);

const list = (v: unknown, key: string): string[] =>
  (Array.isArray(v) ? v : []).map((x) => (x as Json | null)?.[key]).filter((x): x is string => typeof x === "string");

// "example.com" for a domain, the address for one part of a site. The ones the
// person owns come first; ones they only asked for don't count.
const sites = (v: unknown): string[] =>
  (Array.isArray(v) ? (v as Json[]) : [])
    .filter((s) => typeof s?.siteUrl === "string" && s.permissionLevel !== "siteUnverifiedUser")
    .sort((a, b) => Number(b.permissionLevel === "siteOwner") - Number(a.permissionLevel === "siteOwner"))
    .map((s) => String(s.siteUrl).replace(/^sc-domain:|^https?:\/\//, "").replace(/\/$/, ""));

type Lookup = { url: string; ids: (body: Json) => string[]; name?: (body: Json) => string | undefined; image?: (body: Json) => string | undefined };
const LOOKUPS: Record<string, Lookup> = {
  github: {
    url: "https://api.github.com/user",
    ids: (b) => (b.id === undefined ? [] : [String(b.id)]),
    name: (b) => (typeof b.login === "string" ? (typeof b.name === "string" && b.name ? `${b.name} (@${b.login})` : `@${b.login}`) : undefined),
    image: (b) => (typeof b.avatar_url === "string" && b.avatar_url.startsWith("https://") ? b.avatar_url : undefined),
  },
  google_analytics: {
    url: "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200",
    ids: (b) => list(b.accountSummaries, "account"),
    // "Ann's bakery (Web app, Shop)": an account, and the properties in it.
    name: (b) =>
      reaches(
        (Array.isArray(b.accountSummaries) ? (b.accountSummaries as Json[]) : []).flatMap((a) => {
          if (typeof a?.displayName !== "string") return [];
          const properties = reaches(list(a.propertySummaries, "displayName"));
          return [properties ? `${a.displayName} (${properties})` : a.displayName];
        }),
      ),
  },
  search_console: { url: "https://searchconsole.googleapis.com/webmasters/v3/sites", ids: (b) => list(b.siteEntry, "siteUrl"), name: (b) => reaches(sites(b.siteEntry)) },
  // A YouTube sign-in is for one channel, whose name the instance shows.
  youtube: {
    url: "https://youtube.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    ids: (b) => list(b.items, "id"),
    name: (b) => {
      const snippet = ((Array.isArray(b.items) ? b.items[0] : null) as { snippet?: { title?: unknown; customUrl?: unknown } } | null)?.snippet;
      const [title, handle] = [snippet?.title, snippet?.customUrl].map((v) => (typeof v === "string" ? v : ""));
      return (title && handle ? `${title} (${handle})` : title || handle) || undefined;
    },
    image: (b) => {
      const pics = ((Array.isArray(b.items) ? b.items[0] : null) as { snippet?: { thumbnails?: Record<string, { url?: unknown } | undefined> } } | null)?.snippet?.thumbnails;
      const url = pics?.default?.url ?? pics?.medium?.url;
      return typeof url === "string" && url.startsWith("https://") ? url : undefined;
    },
  },
};

export type AccountLook = { status: "ok"; ids: string[]; name?: string; image?: string } | { status: "refused" } | { status: "unknown" };

export async function lookAtAccount(appSlug: string, accessToken: string): Promise<AccountLook> {
  const look = LOOKUPS[appSlug];
  if (!look) return { status: "unknown" };
  try {
    const res = await fetch(look.url, {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json", "user-agent": "Zeqqat" },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) return { status: "refused" };
    if (!res.ok) return { status: "unknown" };
    const body = (await res.json()) as Json;
    const name = look.name?.(body);
    const image = look.image?.(body);
    return { status: "ok", ids: look.ids(body), ...(name ? { name } : {}), ...(image ? { image } : {}) };
  } catch {
    return { status: "unknown" };
  }
}

// Only a clear difference counts: something was reached before and none of
// it is now. Anything Zeqqat couldn't look up is given the benefit.
export function isOtherAccount(before: string[] | undefined, now: string[] | undefined): boolean {
  if (!before?.length || !now) return false;
  return !before.some((id) => now.includes(id));
}

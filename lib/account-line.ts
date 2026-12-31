import { CONNECT_HINTS, MCP_PRESETS } from "./app-presets";

// What tells one connection of an app from another, in one line: the account
// it belongs to (lib/instance-account.ts), and its address where the address
// says something. Safe for the browser: names and hosts, no keys.

// keyOnly: the app doesn't say whose key it is, so the page shows the key's
// ends instead, as Manage does (lib/key-hint.ts). Never sent to an AI.
export type Account = { name: string; image: string | null; keyOnly?: boolean };

export const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

// Addresses everyone's connection has, so they tell nothing apart.
const SHARED = new Set([
  ...Object.values(CONNECT_HINTS).flatMap((h) => (h.fixedUrl ? [hostOf(h.fixedUrl)] : [])),
  ...MCP_PRESETS.flatMap((p) => (p.url ? [hostOf(p.url)] : [])),
  "youtube.googleapis.com",
  "analyticsdata.googleapis.com",
  "searchconsole.googleapis.com",
  "app.openseo.so",
  "app.coolify.io",
  "api.openship.io",
]);

export const isShared = (host: string) => SHARED.has(host);

// "Ann's kitchen (@annskitchen)", or "Root Team on coolify.example.com".
// Null when the app says nothing and the address is everyone's.
export function accountLine(host: string, account: Account | null | undefined): string | null {
  const own = isShared(host) ? null : host;
  if (account?.name) return own ? `${account.name} on ${own}` : account.name;
  return own;
}

// What an AI is told: the same, with an email address cut to what tells two
// apart. It goes to whichever company runs the AI.
export function accountForAi(host: string, account: Account | null | undefined): string | null {
  return accountLine(host, account?.keyOnly ? null : account)?.replace(/([\w.+-]{1,3})[\w.+-]*@([\w-]+(?:\.[\w-]+)+)/g, "$1***@$2") ?? null;
}

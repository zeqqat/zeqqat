import { CONNECT_HINTS, MCP_PRESETS } from "./app-presets";

// What tells one connection of an app from another, in one line: the account
// it belongs to (lib/instance-account.ts), and its address where the address
// says something. Safe for the browser: names and hosts, no keys.

export type Account = { name: string; image: string | null };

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

// "Perminus Gaita (@perminusgaita)", or "Root Team on coolify.example.com".
// Null when the app says nothing and the address is everyone's.
export function accountLine(host: string, account: Account | null | undefined): string | null {
  const own = SHARED.has(host) ? null : host;
  if (account?.name) return own ? `${account.name} on ${own}` : account.name;
  return own;
}

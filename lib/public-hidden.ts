import { YOUTUBE_SLUG } from "./oauth-apps";

// Apps an account keeps off its public pages (zeqqat.com/<account> and the
// tool pages under it). Members of the account still see them everywhere
// in the dashboard. Zeqqat Operator is the operator stats API
// (lib/operator.ts): nothing in it is public, so its name and tools aren't
// listed either. YouTube is hidden while it's offered only to the accounts
// in ZEQQAT_YOUTUBE_ACCOUNTS, so nobody finds an app they can't connect.
export function hiddenApps(): string[] {
  return ["zeqqat_operator", ...(process.env.ZEQQAT_YOUTUBE_ACCOUNTS?.trim() ? [YOUTUBE_SLUG] : [])];
}

export function hiddenFromPublic(slug: string): boolean {
  return hiddenApps().includes(slug);
}

// Apps an account keeps off its public pages (zeqqat.com/<account> and the
// tool pages under it). Members of the account still see them everywhere
// in the dashboard. Zeqqat Operator is the operator stats API
// (lib/operator.ts): nothing in it is public, so its name and tools aren't
// listed either.
export const HIDDEN_FROM_PUBLIC = ["zeqqat_operator"];

export function hiddenFromPublic(slug: string): boolean {
  return HIDDEN_FROM_PUBLIC.includes(slug);
}

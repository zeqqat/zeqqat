// An account is connected once: a second connection of an app is for another
// of its accounts. What the pages say when someone comes with one that is
// already connected (lib/instance-account.ts takenBy). Safe for the browser.

// The connection that has it, and how that was told: the app named the same
// account, or it's the same key, or the same address of an app with no key.
export type Taken = { alias: string; by: "account" | "key" | "address"; account: string | null };

export function takenText(t: Taken, outcome: "saved" | "changed"): string {
  const what =
    t.by === "account"
      ? `"${t.alias}" is already connected to this account${t.account ? `, ${t.account}` : ""}`
      : t.by === "key"
        ? `"${t.alias}" already uses this key`
        : `"${t.alias}" is already connected to the same place`;
  return `${what}, so nothing was ${outcome}. Use "${t.alias}", or connect a different account.`;
}

// The same after a sign-in, which comes back through the address: only the
// connection's name travels there (?has=).
export function signedInToTaken(has: string | undefined, label: string, outcome: "saved" | "changed", channel = false): string {
  const other = has && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(has) ? `"${has}"` : "another connection";
  if (channel) {
    return `${label} signed in to the channel ${other} already has, so nothing was ${outcome}. Sign in again and pick the other channel on ${label}'s page. It can be listed under an older name.`;
  }
  return `That is the account ${other} already has, so nothing was ${outcome}. To connect a different one, switch to it in ${label} first, then sign in again.`;
}

// Whose name a new app's tools go under, for the operator only
// (lib/catalog-owner.ts): @zeqqat by default, or their own account for a
// private tool. Everyone else's apps go under their account, with no choice.
export function CatalogChoice({ zeqqat, account }: { zeqqat: string; account: string }) {
  return (
    <div className="zq-field">
      <span className="zq-label">Add its tools under</span>
      <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
        <input type="radio" name="catalog" value="zeqqat" defaultChecked />
        <span>
          <b>@{zeqqat}</b> (Zeqqat&apos;s own apps)
        </span>
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4 }}>
        <input type="radio" name="catalog" value="account" />
        <span>
          <b>@{account}</b> (only for a private tool of your own)
        </span>
      </label>
    </div>
  );
}

import type { Account } from "../lib/account-line";
import { accountLine } from "../lib/account-line";
import { AccountPic, type InstanceCard } from "./InstanceCards";

// Said right after connecting: which account it turned out to be, since the
// name is only what the person typed before they signed in.
export function ConnectedTo({ name, card }: { name: string; card?: InstanceCard }) {
  const line = card?.account ? accountLine(card.host, card.account) : null;
  return (
    <div className="zq-ok-box" role="status" style={{ marginBottom: 16 }}>
      <span className="ic" aria-hidden="true">
        ✓
      </span>
      <span>
        {line ? (
          <>
            Connected <AccountPic account={card!.account} />
            <b>{line}</b> as {name}.
          </>
        ) : (
          <>
            Connected <b>{name}</b>. Its key is saved and encrypted.
          </>
        )}
      </span>
    </div>
  );
}

export function SignedInAgain({ account }: { account?: Account | null }) {
  return account ? (
    <>
      Signed in to <AccountPic account={account} />
      <b>{account.name}</b>. Agents can use it now.
    </>
  ) : (
    <>Signed in again. Agents can use it now.</>
  );
}

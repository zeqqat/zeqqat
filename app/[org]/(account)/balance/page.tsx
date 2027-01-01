import { notFound } from "next/navigation";
import { startTopupAction } from "../../../../lib/actions/paid";
import { accountHref, requireAccount } from "../../../../lib/guard";
import { balanceOf, history } from "../../../../lib/paid/ledger";
import { returnedTopup } from "../../../../lib/paid/pill";
import { payText } from "../../../../lib/paid/paystack";
import { dollars, paid, paidFor, STUDIO_SLUG } from "../../../../lib/paid/settings";
import { prices } from "../../../../lib/paid/studio";

// What the account has to spend on Zeqqat Studio, adding money, and where it
// went. Only there while paying Zeqqat is on (lib/paid/settings.ts).

const MESSAGES: Record<string, { ok?: boolean; text: string }> = {
  paid: { ok: true, text: "Your payment is in." },
  waiting: { text: "Paystack hasn't confirmed this payment yet. If you paid, it is added by itself as soon as it does." },
  reversed: { text: "This payment was given back, so it is no longer on your balance." },
  wrong: { text: "The amount paid isn't the amount asked for, so nothing was added. Get in touch and we'll sort it out." },
  amount: { text: "Pick one of the amounts." },
  paystack: { text: "Paystack can't be reached right now, and nothing was charged. Try again in a minute." },
};

const when = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });

export default async function BalancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!paid()) notFound();
  const { acct } = await requireAccount();
  const s = paidFor(acct.organizationSlug);
  if (!s) notFound();
  const params = await searchParams;
  // Confirmed since they came back: say so, without a new visit.
  const payment = params.payment === "waiting" && (await returnedTopup(acct.organizationId))?.status === "paid" ? "paid" : params.payment;
  const message = typeof payment === "string" && Object.hasOwn(MESSAGES, payment) ? MESSAGES[payment] : null;
  const [b, rows] = await Promise.all([balanceOf(acct.organizationId), history(acct.organizationId)]);
  const owner = acct.orgRole === "owner";

  return (
    <div style={{ maxWidth: 640 }}>
      {message && (
        <div className={`${message.ok ? "zq-ok-box" : "zq-warn-box"} zq-st-msg`} role={message.ok ? "status" : "alert"}>
          <span className="ic" aria-hidden="true">
            {message.ok ? "✓" : "!"}
          </span>
          <span>{message.text}</span>
        </div>
      )}

      <div className="zq-panel-box">
        <p className="zq-label">Balance</p>
        <p style={{ fontSize: 34, fontWeight: 600, margin: "4px 0" }} data-testid="balance">
          {dollars(b.available)}
        </p>
        <p className="zq-help">
          {b.held > 0 ? `${dollars(b.held)} more is set aside for work being made. ` : ""}
          Your AI and your loops spend it with <a className="zq-textlink" href={accountHref(acct, `/apps/add?app=${STUDIO_SLUG}`)}>Zeqqat Studio</a>, and stop when it runs out. Work that fails costs nothing.
        </p>
        {owner ? (
          <form action={startTopupAction} className="zq-row-actions" style={{ marginTop: 14, flexWrap: "wrap" }}>
            {s.topups.map((n) => (
              <button key={n} type="submit" name="amount" value={n} className="zq-action">
                Add ${n}
                {s.paystack.currency !== "USD" && ` (${payText(s, n)})`}
              </button>
            ))}
          </form>
        ) : (
          <p className="zq-help">An owner of @{acct.organizationSlug} can add money.</p>
        )}
        {owner && <p className="zq-help">You pay on Paystack, by card{s.paystack.currency === "KES" ? " or M-Pesa" : ""}. Zeqqat never sees your card.</p>}
      </div>

      <div className="zq-panel-box" style={{ marginTop: 16 }}>
        <p className="zq-label">What it costs</p>
        <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
          {prices(s).map((p) => (
            <li key={p.what} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "6px 0" }}>
              <span>{p.what}</span>
              <span>{p.price}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="zq-panel-box" style={{ marginTop: 16 }}>
        <p className="zq-label">History</p>
        {rows.length === 0 && <p className="zq-help">Nothing yet.</p>}
        <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
          {rows.map((r) => (
            <li key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "8px 0", borderTop: "1px solid var(--line)" }}>
              <span>
                {r.what}
                <span className="zq-help" style={{ display: "block", margin: 0 }}>
                  {when(r.at)} UTC{r.note ? `. ${r.note}` : ""}
                </span>
              </span>
              <span>{r.amount > 0 ? `+${dollars(r.amount)}` : dollars(r.amount)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

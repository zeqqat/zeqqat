"use server";

import { redirect } from "next/navigation";
import { accountHref, requireOrgOwner } from "../guard";
import { startTopup } from "../paid/paystack";

// "Add $10" on the Balance page: on to Paystack's own page.
export async function startTopupAction(formData: FormData) {
  const { user, acct } = await requireOrgOwner();
  const r = await startTopup({ organizationId: acct.organizationId, account: acct.organizationSlug, userId: user.id, email: user.email, amount: Number(formData.get("amount")) });
  redirect("url" in r ? r.url : accountHref(acct, `/balance?payment=${r.error}`));
}

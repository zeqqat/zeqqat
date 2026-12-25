import { publicUrl } from "../../../../../lib/env";
import { confirmTopup } from "../../../../../lib/paid/paystack";

// Where Paystack sends people after paying. An M-Pesa payment can take a
// little longer than they do: then the webhook adds it.
export async function GET(req: Request) {
  const reference = new URL(req.url).searchParams.get("reference") ?? "";
  let to = "/";
  try {
    const r = await confirmTopup(reference);
    if (r.state !== "unknown" && r.account) to = `/${r.account}/balance?payment=${r.state}`;
  } catch (err) {
    console.error("[zeqqat] checking a payment failed:", err instanceof Error ? err.message : err);
  }
  return Response.redirect(new URL(to, publicUrl()), 303);
}

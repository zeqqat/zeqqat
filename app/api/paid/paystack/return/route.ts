import { cookies } from "next/headers";
import { publicUrl } from "../../../../../lib/env";
import { confirmTopup } from "../../../../../lib/paid/paystack";
import { TOPUP_COOKIE, TOPUP_COOKIE_SECONDS } from "../../../../../lib/paid/pill";

// Where Paystack sends people after paying. An M-Pesa payment can take a
// little longer than they do: then the webhook adds it, and the top bar says
// it is on its way until it has (lib/paid/pill.ts).
export async function GET(req: Request) {
  const reference = new URL(req.url).searchParams.get("reference") ?? "";
  let to = "/";
  try {
    const r = await confirmTopup(reference);
    if (r.state !== "unknown" && r.account) to = `/${r.account}/balance?payment=${r.state}`;
    if (r.state === "waiting" && r.moving) {
      (await cookies()).set(TOPUP_COOKIE, reference, { httpOnly: true, sameSite: "lax", secure: publicUrl().startsWith("https:"), path: "/", maxAge: TOPUP_COOKIE_SECONDS });
    }
  } catch (err) {
    console.error("[zeqqat] checking a payment failed:", err instanceof Error ? err.message : err);
  }
  return Response.redirect(new URL(to, publicUrl()), 303);
}

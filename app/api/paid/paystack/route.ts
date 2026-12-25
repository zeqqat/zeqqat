import { confirmTopup, referenceIn } from "../../../../lib/paid/paystack";
import { paid } from "../../../../lib/paid/settings";

// Paystack's webhook. What it says is only a reason to ask Paystack about
// that payment (lib/paid/paystack.ts), so a made-up event can do nothing. An
// error makes Paystack send it again later.
export async function POST(req: Request) {
  if (!paid()) return new Response(null, { status: 404 });
  const text = await req.text();
  if (text.length > 200_000) return new Response(null, { status: 413 });
  let event: unknown;
  try {
    event = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const reference = referenceIn(event);
  if (reference) {
    try {
      await confirmTopup(reference);
    } catch (err) {
      console.error("[zeqqat] checking a payment failed:", err instanceof Error ? err.message : err);
      return new Response(null, { status: 503 });
    }
  }
  return new Response(null, { status: 200 });
}

import { deviceFromRequest, finishRelayCall, MAX_RESULT_BYTES } from "../../../../lib/local-relay";

// The computer's answer to one call it claimed.
export async function POST(req: Request) {
  const device = await deviceFromRequest(req);
  if (!device) return Response.json({ error: "This computer isn't signed in to Zeqqat. Run `zeqqat login`." }, { status: 401 });
  const raw = await req.text();
  let body: { id?: unknown; result?: unknown; error?: unknown };
  try {
    body = raw.length > MAX_RESULT_BYTES ? { error: "The result was too big to send back (over 5 MB)." } : JSON.parse(raw);
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  if (raw.length > MAX_RESULT_BYTES) {
    const m = /"id"\s*:\s*"([0-9a-f-]{36})"/.exec(raw.slice(0, 200));
    if (m) await finishRelayCall(device.id, m[1], { error: "The result was too big to send back (over 5 MB)." });
    return Response.json({ error: "Too big." }, { status: 413 });
  }
  if (typeof body.id !== "string") return Response.json({ error: "id is required." }, { status: 400 });
  const ok = await finishRelayCall(device.id, body.id, {
    result: body.result,
    error: typeof body.error === "string" ? body.error : undefined,
  });
  // A call the executor already gave up on: nothing to do.
  return Response.json({ ok });
}

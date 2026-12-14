import { deviceFromRequest, pollCalls } from "../../../../lib/local-relay";

// The CLI's long-poll: answers with the calls waiting for this computer, or
// an empty list after about 25 seconds (lib/local-relay.ts).
export async function POST(req: Request) {
  const device = await deviceFromRequest(req);
  if (!device) return Response.json({ error: "This computer isn't signed in to Zeqqat. Run `zeqqat login`." }, { status: 401 });
  const calls = await pollCalls(device.id, undefined, req.signal);
  return Response.json({ calls }, { headers: { "cache-control": "no-store" } });
}

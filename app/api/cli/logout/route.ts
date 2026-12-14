import { eq } from "drizzle-orm";
import { db } from "../../../../db";
import { cliDevice } from "../../../../db/schema";
import { deviceFromRequest } from "../../../../lib/local-relay";

// `zeqqat logout`: the token stops working. Its instances stay (with their
// call history) and say the computer was signed out.
export async function POST(req: Request) {
  const device = await deviceFromRequest(req);
  if (!device) return Response.json({ ok: true });
  await db.update(cliDevice).set({ revokedAt: new Date() }).where(eq(cliDevice.id, device.id));
  return Response.json({ ok: true });
}

import { eq } from "drizzle-orm";
import { db } from "../../../../db";
import { cliDevice } from "../../../../db/schema";
import { deviceFromRequest } from "../../../../lib/local-relay";
import { parseServers, registerServers } from "../../../../lib/local-servers";

// The CLI reports the MCP servers it started and their tools, on every start
// (lib/local-servers.ts). The catalog follows what the servers list.
export async function POST(req: Request) {
  const device = await deviceFromRequest(req);
  if (!device) return Response.json({ error: "This computer isn't signed in to Zeqqat. Run `zeqqat login`." }, { status: 401 });
  const raw = await req.text();
  if (raw.length > 5_000_000) return Response.json({ error: "Too big." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  const parsed = parseServers(body);
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });
  const b = body as { cliVersion?: unknown; platform?: unknown };
  await db
    .update(cliDevice)
    .set({
      lastSeenAt: new Date(),
      cliVersion: typeof b.cliVersion === "string" ? b.cliVersion.slice(0, 40) : device.cliVersion,
      platform: typeof b.platform === "string" ? b.platform.slice(0, 40) : device.platform,
    })
    .where(eq(cliDevice.id, device.id));
  const servers = await registerServers(device, parsed.servers);
  return Response.json({ servers });
}

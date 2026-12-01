import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { telemetryInstall } from "../../../db/schema";
import { edition } from "../../../lib/edition";
import { rateLimit } from "../../../lib/rate-limit";
import { pingSchema } from "../../../lib/telemetry";

// Receives install pings (lib/telemetry.ts). Only the hosted zeqqat.com
// accepts them; a self-hosted install answers 404. Stores the install id,
// version and when it was seen. No IP address is stored, and the rate
// limit is keyed on the install id for that reason.

const MAX_BODY = 1024;

export async function POST(request: Request) {
  if (edition() !== "cloud") return new Response(null, { status: 404 });

  const text = await request.text();
  if (text.length > MAX_BODY) return new Response(null, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = pingSchema.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  const { installId, version, failedStep } = parsed.data;
  const stage = parsed.data.stage ?? "ready"; // older versions send no stage

  if (!(await rateLimit(`telemetry:${installId}`, 10, 60 * 60 * 1000))) {
    return new Response(null, { status: 429 });
  }

  // "starting" only creates the row or marks it seen; it never changes a
  // status, so it can arrive after "ready" without harm. ping_count counts
  // "ready" pings only.
  const set =
    stage === "ready"
      ? { version, lastSeenAt: sql`now()`, pingCount: sql`${telemetryInstall.pingCount} + 1`, status: "ready", failedStep: null }
      : stage === "failed"
        ? { version, lastSeenAt: sql`now()`, status: "failed", failedStep: failedStep ?? null, lastFailedAt: sql`now()` }
        : { version, lastSeenAt: sql`now()` };

  await db
    .insert(telemetryInstall)
    .values({
      installId,
      version,
      status: stage,
      pingCount: stage === "ready" ? 1 : 0,
      failedStep: stage === "failed" ? failedStep : null,
      lastFailedAt: stage === "failed" ? sql`now()` : null,
    })
    .onConflictDoUpdate({ target: telemetryInstall.installId, set });

  return new Response(null, { status: 204 });
}

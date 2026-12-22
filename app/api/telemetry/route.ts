import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { telemetryInstall } from "../../../db/schema";
import { edition } from "../../../lib/edition";
import { rateLimit } from "../../../lib/rate-limit";
import { pingSchema } from "../../../lib/telemetry";

// Receives install pings (lib/telemetry.ts). Only the hosted zeqqat.com
// accepts them; a self-hosted install answers 404. Stores the install id,
// version, when it was seen and its usage (which kinds of apps, whether an
// agent is connected, a range of calls). No IP address is stored, and the rate
// limit is keyed on the install id for that reason.

const MAX_BODY = 2048;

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
  const { installId, version, failedStep, usage, test } = parsed.data;
  const stage = parsed.data.stage ?? "ready"; // older versions send no stage

  if (!(await rateLimit(`telemetry:${installId}`, 10, 60 * 60 * 1000))) {
    return new Response(null, { status: 429 });
  }

  // Usage replaces the last one reported; the first_* times are only ever
  // set once. Pings without usage (older versions) leave it alone.
  const now = sql`now()`;
  const reached = {
    firstAppAt: !!usage && usage.apps.length > 0,
    firstAgentAt: !!usage?.agent,
    firstCallAt: !!usage && usage.calls7d !== "0",
  };
  const usageValues = {
    ...(usage && { usageAt: now, apps: usage.apps, agent: usage.agent, calls7d: usage.calls7d }),
    ...(test && { test: true }),
  };
  const firsts = {
    ...(reached.firstAppAt && { firstAppAt: sql`coalesce(${telemetryInstall.firstAppAt}, now())` }),
    ...(reached.firstAgentAt && { firstAgentAt: sql`coalesce(${telemetryInstall.firstAgentAt}, now())` }),
    ...(reached.firstCallAt && { firstCallAt: sql`coalesce(${telemetryInstall.firstCallAt}, now())` }),
  };

  // "starting" only creates the row or marks it seen; it never changes a
  // status, so it can arrive after "ready" without harm. ping_count counts
  // "ready" pings only. "usage" comes from an install that is up.
  const set =
    stage === "ready"
      ? { version, lastSeenAt: sql`now()`, pingCount: sql`${telemetryInstall.pingCount} + 1`, status: "ready", failedStep: null }
      : stage === "failed"
        ? { version, lastSeenAt: sql`now()`, status: "failed", failedStep: failedStep ?? null, lastFailedAt: sql`now()` }
        : { version, lastSeenAt: sql`now()` };
  const status = stage === "usage" ? "ready" : stage;

  await db
    .insert(telemetryInstall)
    .values({
      installId,
      version,
      status,
      pingCount: stage === "ready" ? 1 : 0,
      failedStep: stage === "failed" ? failedStep : null,
      lastFailedAt: stage === "failed" ? sql`now()` : null,
      ...usageValues,
      firstAppAt: reached.firstAppAt ? now : null,
      firstAgentAt: reached.firstAgentAt ? now : null,
      firstCallAt: reached.firstCallAt ? now : null,
    })
    .onConflictDoUpdate({ target: telemetryInstall.installId, set: { ...set, ...usageValues, ...firsts } });

  return new Response(null, { status: 204 });
}

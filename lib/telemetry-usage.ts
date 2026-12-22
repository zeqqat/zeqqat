import { and, count, eq, gte, isNotNull, isNull, ne } from "drizzle-orm";
import { db } from "../db";
import { callLog, instance, integration, oauthGrant } from "../db/schema";
import { liveGrant } from "./agent-live";
import { MCP_PRESETS } from "./app-presets";
import type { Usage } from "./telemetry";

// The usage part of an install ping: which kinds of apps are connected,
// whether any agent is, and a rough range of calls in the last 7 days.
// Never names, addresses, keys, tools or exact counts. An app Zeqqat
// doesn't ship (imported from someone's own spec or MCP link) is "other",
// because its name could say who runs the install.

const PRESET_SLUGS = new Set(MCP_PRESETS.map((p) => p.slug));

export function publicAppName(app: { slug: string; official: boolean; mcpPath: string | null }): string {
  return app.official || (app.mcpPath !== null && PRESET_SLUGS.has(app.slug)) ? app.slug : "other";
}

export function callRange(n: number): Usage["calls7d"] {
  if (n <= 0) return "0";
  if (n <= 10) return "1-10";
  return n <= 100 ? "11-100" : "100+";
}

export async function currentUsage(): Promise<Usage> {
  const [apps, [agent], [calls]] = await Promise.all([
    db
      .selectDistinct({ slug: integration.slug, official: integration.official, mcpPath: integration.mcpPath })
      .from(instance)
      .innerJoin(integration, eq(integration.id, instance.integrationId))
      .where(isNull(instance.keyDeletedAt)),
    db.select({ id: oauthGrant.id }).from(oauthGrant).where(liveGrant).limit(1),
    // Calls that reached an app: not Zeqqat's own lookups, not blocked ones.
    db
      .select({ n: count() })
      .from(callLog)
      .where(and(isNotNull(callLog.apiEndpointId), ne(callLog.outcome, "blocked"), gte(callLog.createdAt, new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)))),
  ]);
  return {
    apps: [...new Set(apps.map(publicAppName))].sort().slice(0, 20),
    agent: !!agent,
    calls7d: callRange(Number(calls?.n ?? 0)),
  };
}

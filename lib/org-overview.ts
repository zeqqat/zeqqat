import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { callLog, instance, integration, workspaceInstance } from "../db/schema";
import { appCallsOnly, startOfToday } from "./overview";

// The account's Overview (/<username>): today's numbers across the
// workspaces the viewer can open, and the account's apps with the
// workspaces that use each. Same "today" and the same calls as a
// workspace's overview tiles (lib/overview.ts), summed over workspaces.

export type OverviewApp = {
  slug: string;
  name: string;
  logo: string | null;
  // Every instance of the app, so "needs you" can name the one that broke.
  instances: { id: string; alias: string; status: string | null; keyDeleted: boolean; workspaceIds: string[] }[];
  // Workspaces that can reach at least one of the app's instances.
  workspaceIds: string[];
};

export async function accountTodayStats(workspaceIds: string[]) {
  if (workspaceIds.length === 0) return { callsToday: 0, blockedToday: 0, hourly: hourBuckets([]) };
  const today = startOfToday();
  const where = and(inArray(callLog.workspaceId, workspaceIds), appCallsOnly, gte(callLog.createdAt, today));
  const [totals, hours] = await Promise.all([
    db
      .select({
        calls: sql<number>`count(*)::int`,
        blocked: sql<number>`(count(*) filter (where ${callLog.outcome} = 'blocked'))::int`,
      })
      .from(callLog)
      .where(where),
    db
      .select({
        h: sql<number>`extract(hour from ${callLog.createdAt} at time zone 'UTC')::int`,
        n: sql<number>`count(*)::int`,
      })
      .from(callLog)
      .where(where)
      .groupBy(sql`1`),
  ]);
  return {
    callsToday: Number(totals[0]?.calls ?? 0),
    blockedToday: Number(totals[0]?.blocked ?? 0),
    hourly: hourBuckets(hours),
  };
}

function hourBuckets(rows: { h: number; n: number }[]) {
  const hourly = new Array<number>(new Date().getUTCHours() + 1).fill(0);
  for (const r of rows) {
    const h = Number(r.h);
    if (h >= 0 && h < hourly.length) hourly[h] = Number(r.n);
  }
  return hourly;
}

// The account's apps, grouped from its instances. An owner sees every
// instance; anyone else sees the ones their workspaces can use.
export async function accountApps(organizationId: string, workspaceIds: string[], isOwner: boolean): Promise<OverviewApp[]> {
  const rows = await db
    .select({
      id: instance.id,
      alias: instance.alias,
      status: instance.lastStatus,
      keyDeletedAt: instance.keyDeletedAt,
      slug: integration.slug,
      name: integration.name,
      logo: integration.logoUrl,
    })
    .from(instance)
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .where(eq(instance.organizationId, organizationId))
    .orderBy(asc(integration.name), asc(instance.createdAt));
  const ids = rows.map((r) => r.id);
  const links = ids.length
    ? await db
        .select({ instanceId: workspaceInstance.instanceId, workspaceId: workspaceInstance.workspaceId })
        .from(workspaceInstance)
        .where(inArray(workspaceInstance.instanceId, ids))
    : [];
  const visible = new Set(workspaceIds);
  const apps = new Map<string, OverviewApp>();
  for (const r of rows) {
    const wsOf = links.filter((l) => l.instanceId === r.id && visible.has(l.workspaceId)).map((l) => l.workspaceId);
    if (!isOwner && wsOf.length === 0) continue;
    const app = apps.get(r.slug) ?? { slug: r.slug, name: r.name, logo: r.logo, instances: [], workspaceIds: [] };
    app.instances.push({ id: r.id, alias: r.alias, status: r.status, keyDeleted: Boolean(r.keyDeletedAt), workspaceIds: wsOf });
    app.workspaceIds = [...new Set([...app.workspaceIds, ...wsOf])];
    apps.set(r.slug, app);
  }
  return [...apps.values()];
}

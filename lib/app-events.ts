import { and, desc, eq, gte, inArray, min, notExists, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../db";
import { disconnectedInstance as gone, instance, integration, organization, user } from "../db/schema";
import type { Person } from "./activity";
import { inWorkspaces } from "./instance-scope";

// When apps were connected, disconnected and connected again, for Activity,
// and what a disconnected one was, for its page. Connecting needs no record
// of its own: an instance knows who added it and when, and takes that along
// when it is disconnected (lib/instance-ops.ts). So apps connected before
// this existed show too.

export type AppEvent = {
  id: string;
  what: "connected" | "reconnected" | "disconnected";
  at: string; // ISO
  person: Person;
  app: { slug: string; name: string; logo: string | null };
  alias: string;
  instanceId: string;
};

export type Disconnected = {
  id: string; // the instance's id, which its page has
  period: string;
  alias: string;
  app: AppEvent["app"];
  workspaceIds: string[];
  connectedAt: Date;
  connectedBy: Person;
  disconnectedAt: Date;
  disconnectedBy: Person;
};

const u1 = alias(user, "connected_by");
const o1 = alias(organization, "connected_by_account");
const u2 = alias(user, "disconnected_by");
const o2 = alias(organization, "disconnected_by_account");
const person = (name: string | null, username: string | null, image: string | null): Person => (name === null ? null : { name, username, image });

export const inAnyWorkspace = (workspaceIds: string[]): SQL =>
  workspaceIds.length
    ? sql`${gone.workspaceIds} ?| array[${sql.join(
        workspaceIds.map((w) => sql`${w}`),
        sql`, `,
      )}]::text[]`
    : sql`false`;

export const ofAccount = (organizationId: string): SQL => eq(gone.organizationId, organizationId);

// Every past stretch that matches, latest first.
async function periods(where: SQL | undefined, limit: number): Promise<Disconnected[]> {
  const rows = await db
    .select({ d: gone, n1: u1.name, i1: u1.image, s1: o1.slug, n2: u2.name, i2: u2.image, s2: o2.slug })
    .from(gone)
    .leftJoin(u1, eq(u1.id, gone.connectedByUserId))
    .leftJoin(o1, and(eq(o1.ownerUserId, gone.connectedByUserId), eq(o1.kind, "personal")))
    .leftJoin(u2, eq(u2.id, gone.disconnectedByUserId))
    .leftJoin(o2, and(eq(o2.ownerUserId, gone.disconnectedByUserId), eq(o2.kind, "personal")))
    .where(where)
    .orderBy(desc(gone.disconnectedAt))
    .limit(limit);
  return rows.map(({ d, ...p }) => ({
    id: d.instanceId,
    period: d.id,
    alias: d.alias,
    app: { slug: d.appSlug, name: d.appName, logo: d.appLogo },
    workspaceIds: d.workspaceIds,
    connectedAt: d.connectedAt,
    connectedBy: person(p.n1, p.s1, p.i1),
    disconnectedAt: d.disconnectedAt,
    disconnectedBy: person(p.n2, p.s2, p.i2),
  }));
}

// An instance that isn't connected any more: its latest stretch.
export async function disconnectedOne(id: string, where: SQL): Promise<Disconnected | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const notLive = notExists(db.select({ id: instance.id }).from(instance).where(eq(instance.id, gone.instanceId)));
  return (await periods(and(eq(gone.instanceId, id), where, notLive), 1))[0] ?? null;
}

export type AppEventFilter = { limit: number; userIds?: string[]; since?: Date };

export async function appEvents(workspaceIds: string[], f: AppEventFilter): Promise<AppEvent[]> {
  if (!workspaceIds.length || f.userIds?.length === 0) return [];
  const [live, old] = await Promise.all([
    db
      .select({
        id: instance.id,
        at: instance.createdAt,
        alias: instance.alias,
        app: { slug: integration.slug, name: integration.name, logo: integration.logoUrl },
        name: u1.name,
        image: u1.image,
        username: o1.slug,
      })
      .from(instance)
      .innerJoin(integration, eq(integration.id, instance.integrationId))
      .leftJoin(u1, eq(u1.id, instance.createdByUserId))
      .leftJoin(o1, and(eq(o1.ownerUserId, instance.createdByUserId), eq(o1.kind, "personal")))
      .where(
        and(
          inWorkspaces(workspaceIds),
          f.userIds ? inArray(instance.createdByUserId, f.userIds) : undefined,
          f.since ? gte(instance.createdAt, f.since) : undefined,
        ),
      )
      .orderBy(desc(instance.createdAt))
      .limit(f.limit),
    periods(
      and(
        inAnyWorkspace(workspaceIds),
        f.userIds ? or(inArray(gone.connectedByUserId, f.userIds), inArray(gone.disconnectedByUserId, f.userIds)) : undefined,
        f.since ? gte(gone.disconnectedAt, f.since) : undefined,
      ),
      f.limit,
    ),
  ]);

  // Which stretches were not an instance's first.
  const ids = [...new Set([...live, ...old].map((r) => r.id))];
  const first = new Map<string, number>();
  if (ids.length) {
    const rows = await db.select({ id: gone.instanceId, at: min(gone.connectedAt) }).from(gone).where(inArray(gone.instanceId, ids)).groupBy(gone.instanceId);
    for (const r of rows) if (r.at) first.set(r.id, r.at.getTime());
  }
  const connected = (id: string, at: Date) => ((first.get(id) ?? Infinity) < at.getTime() ? ("reconnected" as const) : ("connected" as const));

  const events: AppEvent[] = [
    ...live.map((r) => ({ id: `on-${r.id}`, what: connected(r.id, r.at), at: r.at.toISOString(), person: person(r.name, r.username, r.image), app: r.app, alias: r.alias, instanceId: r.id })),
    ...old.flatMap((d) => [
      { id: `on-${d.period}`, what: connected(d.id, d.connectedAt), at: d.connectedAt.toISOString(), person: d.connectedBy, app: d.app, alias: d.alias, instanceId: d.id },
      { id: `off-${d.period}`, what: "disconnected" as const, at: d.disconnectedAt.toISOString(), person: d.disconnectedBy, app: d.app, alias: d.alias, instanceId: d.id },
    ]),
  ];
  // One stretch can be connected by one person and disconnected by another,
  // on different days: each event is judged on its own.
  const usernames = f.userIds
    ? new Set((await db.select({ s: organization.slug }).from(organization).where(and(inArray(organization.ownerUserId, f.userIds), eq(organization.kind, "personal")))).map((r) => r.s))
    : null;
  return events
    .filter((e) => (!f.since || e.at >= f.since.toISOString()) && (!usernames || (!!e.person?.username && usernames.has(e.person.username))))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, f.limit);
}

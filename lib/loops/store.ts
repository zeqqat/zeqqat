import { and, desc, eq, getTableColumns, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import { loop, loopLap, loopLesson, loopVersion, organization, user } from "../../db/schema";
import { newId } from "../id";
import { renamedTo } from "../username-alias";
import { schedulesFor, waitingIn, type ScheduleRow, type Waiting } from "./auto/schedule";
import { isLoopSlug, loopApps, parseDefinition, shareable, slugify, type LoopDefinition, type LoopKind } from "./definition";

// Loops in the database: reads for the pages and zeqqat_loop, and the
// writes both share. Callers check who may write; this file only keeps the
// rows consistent (every save is a new version, slugs unique per account).

export type LoopRow = typeof loop.$inferSelect;
export type FullLapRow = typeof loopLap.$inferSelect;
// A lap without its saved step results, which can be large and only the
// runtime needs.
export type LapRow = Omit<FullLapRow, "steps">;
export type LessonRow = typeof loopLesson.$inferSelect;
export type VersionRow = typeof loopVersion.$inferSelect;

export type LoopOwner = { slug: string; name: string; kind: string; image: string | null };

export type LoopWithOwner = LoopRow & {
  owner: LoopOwner;
  def: LoopDefinition;
  lastLap: LapRow | null;
  // The newest KPI a lap recorded, and the one before it.
  kpiNow: { value: number; lap: number; source: string | null } | null;
  kpiBefore: number | null;
  // The agent is waiting for an answer to this lap's human check.
  asking: string | null;
  // A public loop this one was copied from, when it has a newer version.
  updateAvailable: number | null;
  needsYou: boolean;
  // Zeqqat starts its laps itself (lib/loops/auto), and a lap of those that
  // waits for a person.
  schedule: ScheduleRow | null;
  waiting: Waiting | null;
};

export function loopRef(ns: string, slug: string): string {
  return `@${ns}/${slug}`;
}

export function loopPath(ns: string, slug: string): string {
  return `/${ns}/loops/${slug}`;
}

export function publicLoopPath(ns: string, slug: string): string {
  return `/loops/${ns}/${slug}`;
}

// The definition as stored, read back through the parser so old rows and
// hand edits still come out in today's shape. A stored definition that no
// longer parses is shown as it is.
export function defOf(row: Pick<LoopRow, "definition" | "kind">): LoopDefinition {
  const parsed = parseDefinition(row.definition, row.kind as LoopKind);
  return parsed.ok ? parsed.def : (row.definition as LoopDefinition);
}

async function ownersOf(orgIds: string[]): Promise<Map<string, LoopOwner>> {
  const out = new Map<string, LoopOwner>();
  if (orgIds.length === 0) return out;
  const rows = await db
    .select({ id: organization.id, slug: organization.slug, name: organization.displayName, kind: organization.kind, image: user.image })
    .from(organization)
    .leftJoin(user, eq(user.id, organization.ownerUserId))
    .where(inArray(organization.id, orgIds));
  for (const r of rows) out.set(r.id, { slug: r.slug, name: r.name, kind: r.kind, image: r.image });
  return out;
}

const { steps: _steps, ...lapCols } = getTableColumns(loopLap);
void _steps;

async function decorate(rows: LoopRow[]): Promise<LoopWithOwner[]> {
  if (rows.length === 0) return [];
  const owners = await ownersOf([...new Set(rows.map((r) => r.organizationId))]);
  const ids = rows.map((r) => r.id);
  // Each loop's last laps: the newest KPI, and the one before for the change.
  const laps = await db
    .select(lapCols)
    .from(loopLap)
    .where(
      and(
        inArray(loopLap.loopId, ids),
        sql`${loopLap.status} <> 'abandoned'`,
        sql`${loopLap.number} > (select max(m.number) from loop_lap m where m.loop_id = ${loopLap.loopId}) - 12`,
      ),
    )
    .orderBy(desc(loopLap.number));
  const byLoop = new Map<string, LapRow[]>();
  for (const l of laps) {
    const list = byLoop.get(l.loopId) ?? [];
    list.push(l);
    byLoop.set(l.loopId, list);
  }
  const srcIds = [...new Set(rows.map((r) => r.copiedFromLoopId).filter((x): x is string => !!x))];
  const sources = srcIds.length
    ? await db.select({ id: loop.id, version: loop.version, visibility: loop.visibility }).from(loop).where(inArray(loop.id, srcIds))
    : [];
  const [schedules, waits] = await Promise.all([schedulesFor(ids), waitingIn(ids)]);
  return rows.map((r) => {
    const schedule = schedules.get(r.id) ?? null;
    const waiting = waits.get(r.id) ?? null;
    const list = byLoop.get(r.id) ?? [];
    const done = list.filter((l) => l.kpiValue !== null);
    const src = sources.find((s) => s.id === r.copiedFromLoopId);
    const last = list[0] ?? null;
    const asking = last?.status === "running" && last.humanCheck?.fired && !last.humanCheck.answer ? last.humanCheck.question || "It needs your OK to go on." : null;
    return {
      ...r,
      owner: owners.get(r.organizationId) ?? { slug: "?", name: "?", kind: "personal", image: null },
      def: defOf(r),
      lastLap: last,
      kpiNow: done[0] ? { value: Number(done[0].kpiValue), lap: done[0].number, source: done[0].kpiSource } : null,
      kpiBefore: done[1] ? Number(done[1].kpiValue) : null,
      asking,
      updateAvailable:
        src && src.visibility === "public" && r.copiedFromVersion !== null && src.version > r.copiedFromVersion ? src.version : null,
      needsYou: r.status === "paused" || last?.status === "stopped" || asking !== null || waiting !== null || !!(schedule?.active && schedule.problem),
      schedule,
      waiting,
    };
  });
}

// The account's loops, or one workspace's.
export async function listLoops(organizationId: string, workspaceId?: string): Promise<LoopWithOwner[]> {
  const rows = await db.select().from(loop).where(and(eq(loop.organizationId, organizationId), workspaceId ? eq(loop.workspaceId, workspaceId) : undefined)).orderBy(sql`greatest(${loop.updatedAt}, ${loop.lastLapAt}) desc`);
  return decorate(rows);
}

export async function listPublicLoopsOf(organizationId: string): Promise<LoopWithOwner[]> {
  const rows = await db
    .select()
    .from(loop)
    .where(and(eq(loop.organizationId, organizationId), eq(loop.visibility, "public")))
    .orderBy(desc(loop.updatedAt));
  return decorate(rows);
}

export async function listPublicLoops(limit = 200): Promise<LoopWithOwner[]> {
  const rows = await db
    .select()
    .from(loop)
    .where(and(eq(loop.visibility, "public"), isNull(loop.copiedFromLoopId)))
    .orderBy(desc(loop.copyCount), desc(loop.lapCount), desc(loop.updatedAt))
    .limit(limit);
  return decorate(rows);
}

export async function getLoopBySlug(ns: string, slug: string): Promise<LoopWithOwner | null> {
  const [now] = await db.select({ id: organization.id }).from(organization).where(eq(organization.slug, ns));
  // An old username still finds the account's loops, so shared links keep working.
  const org = now ?? (await renamedTo(ns));
  if (!org) return null;
  const [row] = await db.select().from(loop).where(and(eq(loop.organizationId, org.id), eq(loop.slug, slug)));
  if (!row) return null;
  return (await decorate([row]))[0];
}

export async function getLoopById(id: string): Promise<LoopWithOwner | null> {
  const [row] = await db.select().from(loop).where(eq(loop.id, id));
  return row ? (await decorate([row]))[0] : null;
}

export async function lapsOf(loopId: string, limit = 50): Promise<LapRow[]> {
  return db
    .select(lapCols)
    .from(loopLap)
    .where(and(eq(loopLap.loopId, loopId), sql`${loopLap.status} <> 'abandoned'`))
    .orderBy(desc(loopLap.number))
    .limit(limit);
}

export async function lessonsOf(loopId: string, opts: { includeRetired?: boolean; limit?: number } = {}): Promise<LessonRow[]> {
  return db
    .select()
    .from(loopLesson)
    .where(and(eq(loopLesson.loopId, loopId), opts.includeRetired ? undefined : isNull(loopLesson.retiredAt)))
    .orderBy(desc(loopLesson.createdAt))
    .limit(opts.limit ?? 50);
}

export type VersionWithMaker = VersionRow & { makerName: string | null; makerImage: string | null };

export async function versionsOf(loopId: string): Promise<VersionWithMaker[]> {
  const rows = await db
    .select({ v: loopVersion, makerName: user.name, makerImage: user.image })
    .from(loopVersion)
    .leftJoin(user, eq(user.id, loopVersion.madeByUserId))
    .where(eq(loopVersion.loopId, loopId))
    .orderBy(desc(loopVersion.version));
  return rows.map((r) => ({ ...r.v, makerName: r.makerName, makerImage: r.makerImage }));
}

// A slug no other loop in the account has: the name's, then _2, _3...
export async function freeSlug(organizationId: string, wanted: string, on: Pick<typeof db, "select"> = db): Promise<string> {
  const base = isLoopSlug(wanted) ? wanted : slugify(wanted);
  const taken = new Set(
    (await on.select({ slug: loop.slug }).from(loop).where(eq(loop.organizationId, organizationId))).map((r) => r.slug),
  );
  // /<account>/loops/new is the page that makes one.
  taken.add("new");
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}_${i}`)) return `${base}_${i}`;
}

export type SaveInput = {
  organizationId: string;
  workspaceId: string | null;
  userId: string | null;
  name: string;
  description: string;
  kind: LoopKind;
  visibility?: "public" | "private";
  definition: LoopDefinition;
  whatChanged: string;
  why?: string;
  model?: string | null;
  slug?: string;
};

export async function createLoop(input: SaveInput & { copiedFrom?: { id: string; name: string; version: number } }): Promise<LoopRow> {
  const id = newId();
  const slug = await freeSlug(input.organizationId, input.slug ?? input.name);
  const [row] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(loop)
      .values({
        id,
        organizationId: input.organizationId,
        workspaceId: input.workspaceId,
        slug,
        name: input.name,
        description: input.description,
        kind: input.kind,
        visibility: input.visibility ?? "private",
        definition: input.definition,
        apps: loopApps(input.definition),
        version: 1,
        createdByUserId: input.userId,
        copiedFromLoopId: input.copiedFrom?.id ?? null,
        copiedFromName: input.copiedFrom?.name ?? null,
        copiedFromVersion: input.copiedFrom?.version ?? null,
      })
      .returning();
    await tx.insert(loopVersion).values({
      id: newId(),
      loopId: id,
      version: 1,
      name: input.name,
      description: input.description,
      kind: input.kind,
      definition: input.definition,
      whatChanged: input.whatChanged,
      why: input.why ?? "",
      madeByUserId: input.userId,
      madeByModel: input.model ?? null,
    });
    if (input.copiedFrom) {
      await tx.update(loop).set({ copyCount: sql`${loop.copyCount} + 1` }).where(eq(loop.id, input.copiedFrom.id));
    }
    return inserted;
  });
  return row;
}

// A new version of an existing loop. Name, kind, description and the
// definition are the new ones; visibility and status stay.
export async function saveVersion(
  loopId: string,
  input: Omit<SaveInput, "organizationId" | "workspaceId" | "slug"> & { afterLap?: number | null; copiedFromVersion?: number },
): Promise<LoopRow> {
  return db.transaction(async (tx) => {
    const [cur] = await tx.select().from(loop).where(eq(loop.id, loopId)).for("update");
    if (!cur) throw new Error("loop not found");
    const version = cur.version + 1;
    const [row] = await tx
      .update(loop)
      .set({
        name: input.name,
        description: input.description,
        kind: input.kind,
        definition: input.definition,
        apps: loopApps(input.definition),
        version,
        ...(input.visibility ? { visibility: input.visibility } : {}),
        ...(input.copiedFromVersion !== undefined ? { copiedFromVersion: input.copiedFromVersion } : {}),
        // A goal loop whose target moved is worth running again.
        ...(cur.status === "done" ? { status: "active" } : {}),
        updatedAt: new Date(),
      })
      .where(eq(loop.id, loopId))
      .returning();
    await tx.insert(loopVersion).values({
      id: newId(),
      loopId,
      version,
      name: input.name,
      description: input.description,
      kind: input.kind,
      definition: input.definition,
      whatChanged: input.whatChanged,
      why: input.why ?? "",
      madeByUserId: input.userId,
      madeByModel: input.model ?? null,
      afterLap: input.afterLap ?? null,
    });
    return row;
  });
}

export async function setLoopStatus(loopId: string, status: "active" | "paused" | "done", reason: string | null = null) {
  await db.update(loop).set({ status, pausedReason: status === "paused" ? reason : null, ...(status === "active" ? { resumedAt: new Date() } : {}), updatedAt: new Date() }).where(eq(loop.id, loopId));
}

export async function setLoopVisibility(loopId: string, visibility: "public" | "private") {
  await db.update(loop).set({ visibility, updatedAt: new Date() }).where(eq(loop.id, loopId));
}

// Moves a loop to another workspace of its account. Not a new version: the
// loop itself is the same.
export async function setLoopWorkspace(loopId: string, workspaceId: string) {
  await db.update(loop).set({ workspaceId, updatedAt: new Date() }).where(eq(loop.id, loopId));
}

export async function deleteLoop(loopId: string) {
  await db.delete(loop).where(eq(loop.id, loopId));
}

// The account's own copy of a public loop: theirs to run and change; it
// only gets "update available" when the source changes.
export async function copyLoop(src: LoopWithOwner, organizationId: string, workspaceId: string | null, userId: string | null): Promise<LoopRow> {
  return createLoop({
    organizationId,
    workspaceId,
    userId,
    name: src.name,
    description: src.description,
    kind: src.kind as LoopKind,
    definition: shareable(src.def),
    whatChanged: `Copied from ${loopRef(src.owner.slug, src.slug)} v${src.version}.`,
    slug: src.slug,
    copiedFrom: { id: src.id, name: loopRef(src.owner.slug, src.slug), version: src.version },
  });
}

// The copy this account already has of a loop, if any.
export async function copyIn(organizationId: string, sourceId: string): Promise<LoopRow | null> {
  const [row] = await db
    .select()
    .from(loop)
    .where(and(eq(loop.organizationId, organizationId), eq(loop.copiedFromLoopId, sourceId)))
    .orderBy(desc(loop.createdAt))
    .limit(1);
  return row ?? null;
}

export async function duplicateLoop(src: LoopWithOwner, userId: string | null): Promise<LoopRow> {
  return createLoop({
    organizationId: src.organizationId,
    workspaceId: src.workspaceId,
    userId,
    name: `${src.name} copy`,
    description: src.description,
    kind: src.kind as LoopKind,
    definition: src.def,
    whatChanged: `Duplicated from ${src.name} v${src.version}.`,
    slug: `${src.slug}_copy`,
  });
}

// A definition with the values and instance picks this account already set.
// Only names the new definition still has are kept.
export function withOwn(next: LoopDefinition, own: LoopDefinition): LoopDefinition {
  const out: LoopDefinition = { ...next };
  if (next.vars) out.vars = Object.fromEntries(Object.entries(next.vars).map(([k, v]) => [k, v || own.vars?.[k] || ""]));
  const apps = new Set(loopApps(next));
  const picks = Object.fromEntries(Object.entries({ ...(own.instances ?? {}), ...(next.instances ?? {}) }).filter(([slot]) => apps.has(slot.split(".")[0])));
  if (Object.keys(picks).length) out.instances = picks;
  return out;
}

// Brings a copy up to its source's current version.
export async function updateFromSource(copy: LoopWithOwner, userId: string | null): Promise<LoopRow | null> {
  if (!copy.copiedFromLoopId) return null;
  const src = await getLoopById(copy.copiedFromLoopId);
  if (!src || src.visibility !== "public") return null;
  return saveVersion(copy.id, {
    userId,
    name: src.name,
    description: src.description,
    kind: src.kind as LoopKind,
    definition: withOwn(shareable(src.def), copy.def),
    whatChanged: `Updated to ${loopRef(src.owner.slug, src.slug)} v${src.version}.`,
    copiedFromVersion: src.version,
  });
}

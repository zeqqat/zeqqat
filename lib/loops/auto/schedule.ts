import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "../../../db";
import { loopAutoLap, loopLap, loopSchedule } from "../../../db/schema";
import { shortName, type ModelInfo } from "./models";
import { nextAfter, whenFrom, whenText, type When } from "./when";

// A loop's schedule in the database, and what its laps cost. Who may change
// one is checked by lib/actions/loop-schedule.ts.

export type ScheduleRow = typeof loopSchedule.$inferSelect;
export type AutoRow = typeof loopAutoLap.$inferSelect;
export type PayWith = "none" | "key" | "credits";

// What a lap waits for. Until someone answers, it does nothing and costs
// nothing, and the loop starts no other lap.
export type Ask =
  // A human check whose rule is true. call: the model's own, still open.
  | { kind: "check"; step: string; question: string; call: string }
  // An AI step wants to change something this loop hasn't been allowed.
  | { kind: "change"; step: string; question: string; call: string; tool: string; inputs: unknown }
  // A workflow step asks first, or doesn't know if a call went through.
  | { kind: "workflow" | "unsure"; step: string; question: string }
  // Only the person's own AI can do this step.
  | { kind: "your_ai"; step: string; why: string };

export const askText = (a: Ask) => (a.kind === "your_ai" ? a.why : a.question);

export async function schedulesFor(loopIds: string[]): Promise<Map<string, ScheduleRow>> {
  if (!loopIds.length) return new Map();
  const rows = await db.select().from(loopSchedule).where(inArray(loopSchedule.loopId, loopIds));
  return new Map(rows.map((r) => [r.loopId, r]));
}

export async function scheduleOf(loopId: string): Promise<ScheduleRow | null> {
  return (await schedulesFor([loopId])).get(loopId) ?? null;
}

export function whenOf(s: Pick<ScheduleRow, "every">): When {
  const w = whenFrom(s.every);
  if (!w) throw new Error("a schedule without a time");
  return w;
}

export function modelOf(s: { modelInfo: unknown }): ModelInfo | null {
  return (s.modelInfo as ModelInfo | null) ?? null;
}

export const modelName = (s: { modelInfo: unknown }) => {
  const m = modelOf(s);
  return m ? shortName(m) : null;
};

// "Jan 2, 9:12" in the schedule's own time zone.
export function atText(at: Date, timeZone: string): string {
  const d = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(at);
  const t = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", minute: "2-digit" }).format(at);
  return `${d}, ${t.replace(/^0/, "")}`;
}

export const zoneText = (tz: string) => tz.split("/").at(-1)!.replace(/_/g, " ");

export function dueText(s: ScheduleRow): string {
  return `${atText(s.nextAt, s.timeZone)} (${zoneText(s.timeZone)} time)`;
}

export type SaveSchedule = Pick<ScheduleRow, "loopId" | "userId" | "workspaceId" | "connectionId" | "timeZone" | "payWith" | "instanceId" | "model" | "modelInfo" | "leave" | "lapLimit" | "monthLimit"> & { when: When };

export async function saveSchedule({ when, ...s }: SaveSchedule): Promise<void> {
  const now = new Date();
  const row = { ...s, every: when, active: true, nextAt: nextAfter(when, s.timeZone, now), dueAt: null, problem: null, problemAt: null, updatedAt: now };
  await db.insert(loopSchedule).values(row).onConflictDoUpdate({ target: loopSchedule.loopId, set: row });
}

export async function stopSchedule(loopId: string): Promise<void> {
  await db.update(loopSchedule).set({ active: false, dueAt: null, problem: null, problemAt: null, updatedAt: new Date() }).where(eq(loopSchedule.loopId, loopId));
}

// What a loop's laps cost since the month began (UTC), with the most a call
// under way can still cost.
export async function spentThisMonth(loopId: string, now = new Date()): Promise<number> {
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [r] = await db
    .select({ n: sql<string>`coalesce(sum(${loopAutoLap.spent} + ${loopAutoLap.pending}), 0)` })
    .from(loopAutoLap)
    .where(and(eq(loopAutoLap.loopId, loopId), gte(loopAutoLap.createdAt, since)));
  return Number(r.n);
}

// The lap Zeqqat has open on a loop itself, working or waiting.
export async function openAutoLap(loopId: string): Promise<AutoRow | null> {
  const [r] = await db
    .select({ a: loopAutoLap })
    .from(loopAutoLap)
    .innerJoin(loopLap, eq(loopLap.id, loopAutoLap.lapId))
    .where(and(eq(loopAutoLap.loopId, loopId), inArray(loopAutoLap.status, ["working", "waiting"]), eq(loopLap.status, "running")))
    .orderBy(desc(loopAutoLap.createdAt))
    .limit(1);
  return r?.a ?? null;
}

export type Waiting = { lapId: string; userId: string | null; ask: Ask };

// For the lists: which of these loops have a lap that waits for someone.
export async function waitingIn(loopIds: string[]): Promise<Map<string, Waiting>> {
  if (!loopIds.length) return new Map();
  const rows = await db
    .select({ loopId: loopAutoLap.loopId, lapId: loopAutoLap.lapId, ask: loopAutoLap.ask, userId: loopLap.userId })
    .from(loopAutoLap)
    .innerJoin(loopLap, eq(loopLap.id, loopAutoLap.lapId))
    .where(and(inArray(loopAutoLap.loopId, loopIds), eq(loopAutoLap.status, "waiting"), eq(loopLap.status, "running")));
  return new Map(rows.filter((r) => r.ask).map((r) => [r.loopId, { lapId: r.lapId, userId: r.userId, ask: r.ask as Ask }]));
}

export type AutoView = { dueAt: Date; missed: number; spent: number; payWith: string };

// What the Laps tab says about the laps Zeqqat ran.
export async function autoViews(lapIds: string[]): Promise<Map<string, AutoView>> {
  if (!lapIds.length) return new Map();
  const rows = await db
    .select({ lapId: loopAutoLap.lapId, dueAt: loopAutoLap.dueAt, missed: loopAutoLap.missed, spent: loopAutoLap.spent, payWith: loopAutoLap.payWith })
    .from(loopAutoLap)
    .where(inArray(loopAutoLap.lapId, lapIds));
  return new Map(rows.map((r) => [r.lapId, r]));
}

export function scheduleText(s: ScheduleRow): string {
  return whenText(whenOf(s));
}

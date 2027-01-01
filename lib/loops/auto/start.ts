import { and, asc, eq, lte } from "drizzle-orm";
import { db } from "../../../db";
import { loopAutoLap, loopLap, loopSchedule } from "../../../db/schema";
import { reachableInstances } from "../../mcp-context";
import { dollars } from "../../paid/settings";
import { callerOfRun } from "../../workflows/caller";
import { varsToSet } from "../definition";
import { readiness, startLap } from "../runtime";
import { getLoopById, type LoopWithOwner } from "../store";
import { driveDueLaps, driveLap, needsModel } from "./lap";
import { infoOf, levelModel, listModels } from "./models";
import { purseFor } from "./pay";
import { modelName, modelOf, openAutoLap, spentThisMonth, whenOf, type PayWith, type ScheduleRow } from "./schedule";
import { missedSince, nextAfter } from "./when";

// Starts laps when they are due. Any number of servers may run this: a
// schedule is claimed in one statement, and one whose server stopped in the
// middle is claimed again a few minutes later and finds the lap it began.

const LOOK_MS = 15_000;
const CLAIM_MS = 3 * 60_000;
// An agent's own lap this young is left alone.
const THEIR_LAP_MS = 6 * 3600_000;

type Outcome = { lapId: string } | { problem: string } | { held: true };

export async function startDueLaps(now = new Date()): Promise<void> {
  const due = await db.select().from(loopSchedule).where(and(eq(loopSchedule.active, true), lte(loopSchedule.nextAt, now))).orderBy(asc(loopSchedule.nextAt)).limit(10);
  for (const s of due) {
    const dueAt = s.dueAt ?? s.nextAt;
    const [mine] = await db
      .update(loopSchedule)
      .set({ nextAt: new Date(now.getTime() + CLAIM_MS), dueAt })
      .where(and(eq(loopSchedule.loopId, s.loopId), eq(loopSchedule.active, true), eq(loopSchedule.nextAt, s.nextAt)))
      .returning();
    if (!mine) continue;
    let out: Outcome;
    try {
      out = await startOne(mine, dueAt, now, s.dueAt !== null);
    } catch (err) {
      console.error(`[zeqqat] starting a lap of loop ${s.loopId} failed:`, err);
      out = { problem: "Zeqqat hit an error of its own and didn't start it." };
    }
    // However many times went by, one lap makes up for them.
    await db
      .update(loopSchedule)
      .set({ nextAt: nextAfter(whenOf(mine), mine.timeZone, now), dueAt: null, ...("problem" in out ? { problem: out.problem, problemAt: now } : "lapId" in out ? { problem: null, problemAt: null } : {}) })
      .where(and(eq(loopSchedule.loopId, s.loopId), eq(loopSchedule.updatedAt, mine.updatedAt)));
    if ("lapId" in out) void driveLap(out.lapId);
  }
}

// Starts one now, outside its times. For the person who set the schedule.
export async function startNow(s: ScheduleRow): Promise<Outcome> {
  const now = new Date();
  const out = await startOne(s, now, now, false);
  if (!("held" in out)) await db.update(loopSchedule).set("problem" in out ? { problem: out.problem, problemAt: now } : { problem: null, problemAt: null }).where(eq(loopSchedule.loopId, s.loopId));
  if ("lapId" in out) void driveLap(out.lapId);
  return out;
}

// again: a start of this same time was cut off before.
async function startOne(s: ScheduleRow, dueAt: Date, now: Date, again: boolean): Promise<Outcome> {
  const l = await getLoopById(s.loopId);
  // Paused, or its goal reached: its times pass by.
  if (!l || l.status !== "active") return { held: true };
  if (await openAutoLap(l.id)) return { held: true };
  const running = await db.select({ number: loopLap.number, startedAt: loopLap.startedAt }).from(loopLap).where(and(eq(loopLap.loopId, l.id), eq(loopLap.status, "running")));
  // No row of Zeqqat's own goes with it (checked above), unless a start was
  // cut off halfway: that one is this person's, with no agent, and goes on.
  const begun = again ? await cutOff(l.id, s) : null;
  const theirs = running.find((r) => now.getTime() - r.startedAt.getTime() < THEIR_LAP_MS);
  if (theirs && !begun) return { problem: `Your own AI had lap ${theirs.number} open, so Zeqqat didn't start another.` };

  const c = await callerOfRun({ connectionId: s.connectionId, workspaceId: s.workspaceId, userId: s.userId, grantId: null, oauthClientId: null, reason: null, requestId: null, lapId: null });
  if ("gone" in c) return { problem: "The MCP URL or the access this schedule was saved with is gone. Save the schedule again." };
  const not = await standsInTheWay(l, await reachableInstances(c.ctx));
  if (not) return { problem: not };

  let info = modelOf(s);
  const ai = needsModel(l.def, s.leave);
  if (ai) {
    if (!info || !s.model || s.payWith === "none") return { problem: "The loop has steps for an AI now, and no model is picked. Pick one on its schedule." };
    const purse = await purseFor({ payWith: s.payWith as PayWith, instanceId: s.instanceId, workspaceId: s.workspaceId, orgSlug: c.ctx.organizationSlug });
    if ("no" in purse) return { problem: purse.no };
    // Today's price and, for credits, today's model of that level. Without
    // the list, what was saved serves.
    const list = await listModels(purse.base);
    const listed = s.payWith === "credits" ? list && levelModel(list, s.model) : list?.find((m) => m.id === s.model);
    if (list && !listed) return { problem: `OpenRouter no longer has ${modelName(s)}. Pick another model.` };
    if (listed) info = infoOf(listed);
    const spent = await spentThisMonth(l.id, now);
    if (spent + s.lapLimit > s.monthLimit) {
      return { problem: `This month's laps cost ${dollars(spent)}, and one more could go over your limit of ${dollars(s.monthLimit)} a month. It starts again next month, or once you raise the limit.` };
    }
  }

  const started = await startLap(c.ctx, l, false);
  if ("busy" in started) return { problem: `Lap ${started.busy.number} was still open, so Zeqqat didn't start another.` };
  await db
    .insert(loopAutoLap)
    .values({
      lapId: started.lap.id,
      loopId: l.id,
      dueAt,
      missed: missedSince(whenOf(s), s.timeZone, dueAt, now),
      payWith: ai ? s.payWith : "none",
      instanceId: s.instanceId,
      model: ai ? s.model : null,
      modelInfo: ai ? info : null,
      leave: s.leave,
      limit: s.lapLimit,
    })
    .onConflictDoNothing();
  await db.update(loopLap).set({ agent: "Zeqqat", model: ai ? modelName({ modelInfo: info }) : null }).where(eq(loopLap.id, started.lap.id));
  return { lapId: started.lap.id };
}

async function cutOff(loopId: string, s: ScheduleRow): Promise<boolean> {
  const rows = await db.select({ userId: loopLap.userId, client: loopLap.oauthClientId }).from(loopLap).where(and(eq(loopLap.loopId, loopId), eq(loopLap.status, "running")));
  return rows.some((r) => r.userId === s.userId && !r.client);
}

// Why a lap can't start, in words for a person. Null when it can.
export async function standsInTheWay(l: LoopWithOwner, instances: Awaited<ReturnType<typeof reachableInstances>>): Promise<string | null> {
  const r = await readiness(l.def, instances);
  if (r.missing.length) return `The MCP URL it runs through doesn't reach ${r.missing.join(", ")}.`;
  const blanks = varsToSet(l.def);
  if (blanks.length) return `It still needs ${blanks.map((b) => b.about || b.name).join(", ")}.`;
  if (r.pick.length) return `It doesn't know which ${r.pick.map((p) => p.app).join(", ")} to use. Pick one under Edit loop, Your values.`;
  if (r.badTools.length) return `One of its steps calls a tool that isn't there. ${r.badTools[0]}`;
  const fresh = [...r.changes].filter(([k]) => !l.okChanges.includes(k)).map(([, t]) => t);
  if (fresh.length) return `It changes something you haven't allowed yet: ${fresh.join("; ")}. Save the schedule again to allow it.`;
  return null;
}

let timer: ReturnType<typeof setInterval> | null = null;

// Started once per server (instrumentation.ts).
export function startLoopScheduler(): void {
  if (timer) return;
  let busy = false;
  const look = async () => {
    if (busy) return;
    busy = true;
    try {
      await startDueLaps();
      await driveDueLaps();
    } catch (err) {
      console.error("[zeqqat] looking for laps that are due failed:", err);
    } finally {
      busy = false;
    }
  };
  void look();
  timer = setInterval(() => void look(), LOOK_MS);
  timer.unref?.();
}

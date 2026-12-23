import { and, asc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { loop, workflowRun, workflowStepRun } from "../../db/schema";
import { findEndpoint } from "../catalog";
import { runEndpoint, toolError, type ToolResult } from "../executor";
import { newId } from "../id";
import type { McpContext } from "../mcp-auth";
import { reachableInstances, type ReachableInstance } from "../mcp-context";
import { toolAllowed } from "../policies";
import { callerOfRun } from "./caller";
import { holds } from "./condition";
import { DEFAULT_TRIES, splitCalls, type OnFailure, type WorkflowStep } from "./definition";
import { fill, readPath, type TemplateScope } from "./template";

// Runs workflows: Zeqqat makes every call itself, reads and changes alike,
// and hands one step's outputs to the next.
//
// Three promises the code below keeps:
//   1. No wider access. Each call goes through runEndpoint, so the policy,
//      the role, the log and the secret rules are the ones a direct call
//      gets, looked up fresh every time (callerOfRun, accessFor).
//   2. Nothing is sent twice by itself. A call that changes something is
//      tried again only when it surely never went through. When that isn't
//      known (a timeout, a 5xx, a restart in the middle), the run stops as
//      "unsure" and says so.
//   3. Nothing is lost on a restart. The run and each step are written
//      before and after every call; whoever holds the row's lock works on
//      it, and startWorkflowPoller() takes over runs left behind.

export type RunRow = typeof workflowRun.$inferSelect;
export type StepRunRow = typeof workflowStepRun.$inferSelect;
export type RunStatus = "running" | "undoing" | "needs_ok" | "unsure" | "done" | "failed" | "stopped";
export const OPEN_RUN: RunStatus[] = ["running", "undoing", "needs_ok", "unsure"];

const LEASE_MS = 45_000;
const HEARTBEAT_MS = 10_000;
const POLLER_MS = 5_000;
// A poll due sooner than this is waited for in place; later ones are left
// to the poller.
const WAIT_HERE_MS = 30_000;
const MAX_OUTPUT = 200_000;
const MAX_PREVIEW = 4_000;

type SavedScope = { now: string; lap: number; vars: Record<string, string>; steps: Record<string, Record<string, unknown>> };

export type Endpoint = NonNullable<Awaited<ReturnType<typeof findEndpoint>>>;
export type Resolved = { ok: true; endpoint: Endpoint; instance: ReachableInstance } | { ok: false; text: string };

// "umami.getWebsiteStats" on this caller's own apps: the instance picked
// for it, else the first one that allows the tool. A step that names one of
// several (instance: "staging") needs its pick, unless an instance has that
// very name.
export async function resolveCall(instances: ReachableInstance[], picks: Record<string, string>, calls: string, slot?: string): Promise<Resolved> {
  const { app, tool } = splitCalls(calls);
  const pool = instances.filter((i) => i.integrationSlug === app);
  if (pool.length === 0) return { ok: false, text: `This MCP URL doesn't reach ${app}.` };
  const wanted = slot ? picks[`${app}.${slot}`] ?? slot : picks[app];
  const named = wanted ? pool.filter((i) => i.alias === wanted) : pool;
  if (named.length === 0) {
    return { ok: false, text: `This MCP URL reaches no ${app} instance called "${wanted}". It reaches ${pool.map((i) => i.alias).join(", ")}.` };
  }
  for (const integrationId of [...new Set(named.map((i) => i.integrationId))]) {
    const endpoint = await findEndpoint(tool, [integrationId]);
    if (!endpoint) continue;
    const same = named.filter((i) => i.integrationId === integrationId);
    return { ok: true, endpoint, instance: same.find((i) => toolAllowed(i.access, endpoint)) ?? same[0] };
  }
  return { ok: false, text: `${app} has no tool called "${tool}". Find its operationId with zeqqat_search, then fix the loop.` };
}

export function changeKey(e: Pick<Endpoint, "integrationSlug" | "name">): string {
  return `${e.integrationSlug}.${e.name}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// One call, tried again while that is safe. A read may always be repeated
// when the trouble looks temporary; a change only when nothing was sent, or
// the app said "too many requests".
async function send(ctx: McpContext, r: Resolved & { ok: true }, inputs: Record<string, unknown>, tries: number, onTry: (n: number) => Promise<boolean>): Promise<ToolResult> {
  const read = r.endpoint.kind === "read";
  let last: ToolResult = toolError("not run");
  for (let n = 1; n <= tries; n++) {
    if (n > 1) await sleep(700 * 2 ** (n - 2));
    if (!(await onTry(n))) return toolError(LOST);
    last = await runEndpoint(ctx, { endpointName: r.endpoint.name, instanceAlias: r.instance.alias, inputs, kind: r.endpoint.kind });
    if (last.ok) return last;
    const unreachable = last.sent === undefined && last.text.startsWith("Could not reach");
    const again = unreachable || last.httpStatus === 429 || (read && last.sent === "maybe");
    if (!again) return last;
  }
  return last;
}
const LOST = "another worker took this run over";

// A single read outside a run: the KPI.
export async function readOnce(ctx: McpContext, picks: Record<string, string>, call: { calls: string; inputs?: Record<string, unknown> }, scope: TemplateScope): Promise<ToolResult> {
  const r = await resolveCall(await reachableInstances(ctx), picks, call.calls);
  if (!r.ok) return toolError(r.text);
  if (r.endpoint.kind !== "read") return toolError(`${r.endpoint.name} isn't a read tool.`);
  const missing: string[] = [];
  const inputs = fill(call.inputs ?? {}, scope, missing) as Record<string, unknown>;
  if (missing.length) return toolError(nothingFor(missing));
  return send(ctx, r, inputs, DEFAULT_TRIES, async () => true);
}

function nothingFor(missing: string[]): string {
  return `There was nothing to fill in ${[...new Set(missing)].map((m) => (/\s\$?each|isn't one/.test(m) ? m : `{{${m}}}`)).join(", ")}. The step it comes from was skipped, or its answer had nothing at that path.`;
}

// ---------------------------------------------------------------------------
// Starting, answering and stopping a run
// ---------------------------------------------------------------------------

function callerCols(ctx: McpContext) {
  return {
    workspaceId: ctx.workspaceId,
    connectionId: ctx.connectionId,
    userId: ctx.userId!,
    oauthClientId: ctx.oauthClientId,
    grantId: ctx.grantId ?? null,
    reason: ctx.reason ?? null,
    requestId: ctx.requestId ?? null,
  };
}

export async function startRun(
  ctx: McpContext,
  p: { loopId: string; lapId: string; stepId: string; steps: WorkflowStep[]; onFailure: OnFailure; picks: Record<string, string>; scope: TemplateScope },
): Promise<RunRow> {
  const scope: SavedScope = { now: p.scope.now.toISOString(), lap: p.scope.lap, vars: p.scope.vars, steps: p.scope.steps };
  const [row] = await db
    .insert(workflowRun)
    .values({ id: newId(), loopId: p.loopId, lapId: p.lapId, stepId: p.stepId, steps: p.steps, onFailure: p.onFailure, picks: p.picks, scope, ...callerCols(ctx) })
    .onConflictDoNothing()
    .returning();
  // Someone started the same step a moment earlier: that run is the one.
  const run = row ?? (await latestRun(p.lapId, p.stepId))!;
  void drive(run.id);
  return run;
}

export async function latestRun(lapId: string, stepId: string): Promise<RunRow | null> {
  const [row] = await db
    .select()
    .from(workflowRun)
    .where(and(eq(workflowRun.lapId, lapId), eq(workflowRun.stepId, stepId)))
    .orderBy(sql`${workflowRun.startedAt} desc`)
    .limit(1);
  return row ?? null;
}

export async function stepRunsOf(runId: string): Promise<StepRunRow[]> {
  return db.select().from(workflowStepRun).where(eq(workflowStepRun.runId, runId)).orderBy(asc(workflowStepRun.position));
}

// Sets a stopped run going again, from the status it is expected to have,
// so two answers at once can't both restart it.
async function goOn(ctx: McpContext, run: RunRow, more: Partial<typeof workflowRun.$inferInsert> = {}): Promise<boolean> {
  const [row] = await db
    .update(workflowRun)
    .set({ status: "running", question: null, error: null, finishedAt: null, nextCheckAt: new Date(), ...callerCols(ctx), ...more })
    .where(and(eq(workflowRun.id, run.id), eq(workflowRun.status, run.status)))
    .returning({ id: workflowRun.id });
  if (row) void drive(run.id);
  return !!row;
}

// The user said yes to what the run asked.
export async function approve(ctx: McpContext, run: RunRow): Promise<boolean> {
  if (run.status !== "needs_ok") return false;
  return goOn(ctx, run, { approved: [...new Set([...run.approved, run.next])] });
}

// A failed run goes on from the step that failed. Not when steps were
// undone: then the caller starts a new run.
export async function retry(ctx: McpContext, run: RunRow): Promise<boolean> {
  if (run.status !== "failed") return false;
  if ((await stepRunsOf(run.id)).some((s) => s.status === "undone" || s.status === "undo_failed")) return false;
  return goOn(ctx, run);
}

// Someone found out what became of an unclear call.
export async function settleUnsure(ctx: McpContext, run: RunRow, answer: "sent" | "not_sent", output: Record<string, unknown> | null): Promise<boolean> {
  if (run.status !== "unsure") return false;
  const where = and(eq(workflowStepRun.runId, run.id), eq(workflowStepRun.position, run.next), eq(workflowStepRun.status, "unsure"));
  if (answer === "sent") {
    await db.update(workflowStepRun).set({ status: "ok", output: output ?? {}, note: "It went through: checked by hand.", finishedAt: new Date() }).where(where);
    return goOn(ctx, run, { next: run.next + 1 });
  }
  await db.delete(workflowStepRun).where(where);
  return goOn(ctx, run);
}

// The lap is over (finished, dropped, taken over): nothing more is sent. A
// call already on its way is let finish and recorded.
export async function stopRuns(lapId: string): Promise<void> {
  await db
    .update(workflowRun)
    .set({ status: "stopped", finishedAt: new Date() })
    .where(and(eq(workflowRun.lapId, lapId), inArray(workflowRun.status, OPEN_RUN)));
}

// ---------------------------------------------------------------------------
// The work
// ---------------------------------------------------------------------------

const driving = new Map<string, Promise<void>>();

export function drive(runId: string): Promise<void> {
  const now = driving.get(runId);
  if (now) return now;
  const p = work(runId)
    .catch((err) => console.error(`[zeqqat] workflow run ${runId} stopped on an error:`, err))
    .finally(() => driving.delete(runId));
  driving.set(runId, p);
  return p;
}

// Waits until the run is over or needs someone, or the time is up.
export async function waitFor(runId: string, ms: number): Promise<RunRow> {
  const until = Date.now() + ms;
  for (;;) {
    const [row] = await db.select().from(workflowRun).where(eq(workflowRun.id, runId));
    if (!row || (row.status !== "running" && row.status !== "undoing") || Date.now() >= until) return row;
    const left = until - Date.now();
    const here = driving.get(runId);
    await Promise.race([sleep(Math.min(left, here ? left : 700)), ...(here ? [here] : [])]);
    // The one driving it let go for a later poll: look again now and then.
    if (!driving.get(runId)) await sleep(Math.min(300, Math.max(0, until - Date.now())));
  }
}

class Lock {
  readonly id = newId();
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(private runId: string) {}

  async take(): Promise<RunRow | null> {
    const now = new Date();
    const [row] = await db
      .update(workflowRun)
      .set({ lockId: this.id, lockedUntil: new Date(now.getTime() + LEASE_MS) })
      .where(
        and(
          eq(workflowRun.id, this.runId),
          inArray(workflowRun.status, ["running", "undoing"]),
          or(isNull(workflowRun.lockedUntil), lt(workflowRun.lockedUntil, now)),
        ),
      )
      .returning();
    if (!row) return null;
    this.timer = setInterval(() => void this.save({}).catch(() => {}), HEARTBEAT_MS);
    this.timer.unref?.();
    return row;
  }

  // Writes to the run while still holding it. null when someone else does,
  // or the run was stopped: then nothing more may be sent.
  async save(set: Partial<typeof workflowRun.$inferInsert>): Promise<RunRow | null> {
    const [row] = await db
      .update(workflowRun)
      .set({ lockedUntil: new Date(Date.now() + LEASE_MS), ...set })
      .where(and(eq(workflowRun.id, this.runId), eq(workflowRun.lockId, this.id), inArray(workflowRun.status, ["running", "undoing"])))
      .returning();
    return row ?? null;
  }

  async drop() {
    if (this.timer) clearInterval(this.timer);
    await db.update(workflowRun).set({ lockId: null, lockedUntil: null }).where(and(eq(workflowRun.id, this.runId), eq(workflowRun.lockId, this.id)));
  }
}

async function keepRow(runId: string, position: number, stepId: string, set: Partial<typeof workflowStepRun.$inferInsert> & { status: string }) {
  await db
    .insert(workflowStepRun)
    .values({ id: newId(), runId, position, stepId, ...set })
    .onConflictDoUpdate({ target: [workflowStepRun.runId, workflowStepRun.position], set });
}

async function work(runId: string): Promise<void> {
  for (;;) {
    const lock = new Lock(runId);
    const run = await lock.take();
    if (!run) return;
    let wait: number | null = null;
    try {
      wait = await goThrough(lock, run);
    } catch (err) {
      // A fault of Zeqqat's own. A call that was going out is found as
      // "sending" by the next worker; without one the run fails here.
      console.error(`[zeqqat] workflow run ${runId}:`, err);
      const rows = await stepRunsOf(runId);
      if (!rows.some((r) => r.status === "sending" || r.status === "undoing")) {
        await lock.save({ status: "failed", error: "Zeqqat hit an error of its own and stopped here.", finishedAt: new Date() });
      }
    } finally {
      await lock.drop();
    }
    if (wait === null || wait > WAIT_HERE_MS) return;
    await sleep(wait);
  }
}

function scopeFor(run: RunRow, rows: StepRunRow[]): TemplateScope {
  const s = run.scope as SavedScope;
  const mine: Record<string, unknown> = {};
  for (const r of rows) if (r.output && r.status !== "failed") mine[r.stepId] = r.output;
  return { now: new Date(s.now), lap: s.lap, vars: s.vars, steps: { ...s.steps, [run.stepId]: mine } };
}

// Goes through the steps that are left. Returns how long to wait for a poll,
// or null when there is nothing to come back for.
async function goThrough(lock: Lock, start: RunRow): Promise<number | null> {
  let run: RunRow = start;
  const steps = run.steps as WorkflowStep[];
  if (run.status === "undoing") {
    await undo(lock, run);
    return null;
  }
  while (run.next < steps.length) {
    const r = await oneStep(lock, run, steps[run.next]);
    if (r.is === "next") {
      const saved = await lock.save({ next: run.next + 1 });
      if (!saved) return null;
      run = saved;
      continue;
    }
    if (r.is === "wait") {
      await lock.save({ nextCheckAt: new Date(Date.now() + r.ms) });
      return r.ms;
    }
    if (r.is === "ask") await lock.save({ status: "needs_ok", question: r.question });
    if (r.is === "unsure") await lock.save({ status: "unsure", error: r.why });
    if (r.is === "failed") {
      const rows = await stepRunsOf(run.id);
      const undoable = run.onFailure === "cascade" && rows.some((x) => x.status === "ok" && steps[x.position]?.compensate);
      const saved = await lock.save(undoable ? { status: "undoing", error: r.why } : { status: "failed", error: r.why, finishedAt: new Date() });
      if (undoable && saved) await undo(lock, saved);
    }
    return null;
  }
  await lock.save({ status: "done", finishedAt: new Date() });
  return null;
}

type Went = { is: "next" } | { is: "wait"; ms: number } | { is: "ask"; question: string } | { is: "failed"; why: string } | { is: "unsure"; why: string } | { is: "lost" };

const UNSURE = "Zeqqat got no clear answer, so it may have gone through. Nothing was sent again.";

async function oneStep(lock: Lock, run: RunRow, step: WorkflowStep): Promise<Went> {
  const at = run.next;
  const rows = await stepRunsOf(run.id);
  const before = rows.find((r) => r.position === at);
  if (before && ["ok", "skipped", "let_go"].includes(before.status)) return { is: "next" };
  if (before?.status === "sending" && before.kind !== "read") {
    await keepRow(run.id, at, step.id, { status: "unsure", note: `Zeqqat restarted while this was being sent. ${UNSURE}`, finishedAt: new Date() });
    return { is: "unsure", why: `"${step.id}" was being sent when Zeqqat restarted. It may have gone through. Nothing was sent again.` };
  }

  const fail = async (why: string, set: Partial<typeof workflowStepRun.$inferInsert> = {}): Promise<Went> => {
    await keepRow(run.id, at, step.id, { ...set, status: step.continue_on_error ? "let_go" : "failed", note: why.slice(0, 1500), finishedAt: new Date() });
    return step.continue_on_error ? { is: "next" } : { is: "failed", why: `"${step.id}" failed. ${why}` };
  };

  const scope = scopeFor(run, rows);
  if (step.if && before?.status !== "waiting" && !holds(step.if, scope)) {
    await keepRow(run.id, at, step.id, { status: "skipped", note: `Not needed: ${step.if} isn't true.`, finishedAt: new Date() });
    return { is: "next" };
  }

  const caller = await callerOfRun(run);
  if ("gone" in caller) {
    await keepRow(run.id, at, step.id, { status: "failed", note: caller.gone, finishedAt: new Date() });
    return { is: "failed", why: caller.gone };
  }
  const r = await resolveCall(await reachableInstances(caller.ctx), run.picks, step.calls, step.instance);
  if (!r.ok) return fail(r.text);
  const kind = r.endpoint.kind;
  const what = { kind, tool: changeKey(r.endpoint), instanceAlias: r.instance.alias };

  if (kind !== "read" && step.poll) return fail(`${step.calls} changes something, so it can't be asked again and again. poll is for read tools.`, what);

  const missing: string[] = [];
  const inputs = fill(step.inputs ?? {}, scope, missing) as Record<string, unknown>;
  if (missing.length) return fail(`Not sent. ${nothingFor(missing)}`, what);

  if (!run.approved.includes(at) && (step.requires_approval || (kind !== "read" && !(await mayChange(run.loopId, what.tool))))) {
    const sent = JSON.stringify(inputs);
    return { is: "ask", question: `Run ${r.endpoint.name} (${kind}) on ${r.instance.integrationTitle} "${r.instance.alias}" with ${sent.length > 1500 ? `${sent.slice(0, 1500)}...` : sent}?` };
  }

  const startedAt = before?.status === "waiting" ? before.startedAt : new Date();
  const tried = before?.tries ?? 0;
  const res = await send(caller.ctx, r, inputs, step.retries ?? DEFAULT_TRIES, async (n) => {
    if (!(await lock.save({}))) return false;
    await keepRow(run.id, at, step.id, { ...what, status: "sending", tries: tried + n, startedAt, note: null, finishedAt: null });
    return true;
  });
  if (!res.ok && res.text === LOST) return { is: "lost" };

  if (!res.ok) {
    if (kind !== "read" && res.sent === "maybe") {
      await keepRow(run.id, at, step.id, { status: "unsure", note: `${res.text.slice(0, 1000)} ${UNSURE}`, finishedAt: new Date() });
      return { is: "unsure", why: `"${step.id}" may or may not have gone through: ${res.text.slice(0, 500)} Nothing was sent again.` };
    }
    return fail(res.text);
  }

  if (step.poll && !holds(step.poll.until, { ...scope, result: res.data })) {
    const waited = Date.now() - startedAt.getTime();
    if (waited + step.poll.every_s * 1000 > step.poll.for_s * 1000) {
      return fail(`Waited ${Math.round(waited / 1000)} seconds and ${step.poll.until} still isn't true.`);
    }
    await keepRow(run.id, at, step.id, { status: "waiting", note: `Waiting until ${step.poll.until}.`, preview: res.text.slice(0, MAX_PREVIEW) });
    return { is: "wait", ms: step.poll.every_s * 1000 };
  }

  const out = pickOutputs(step, res.data);
  await keepRow(run.id, at, step.id, {
    status: "ok",
    output: out.output,
    preview: step.outputs ? null : res.text.slice(0, MAX_PREVIEW),
    note: out.note,
    finishedAt: new Date(),
  });
  return { is: "next" };
}

// Whether the user said this loop may run a tool that changes something.
async function mayChange(loopId: string, tool: string): Promise<boolean> {
  const [l] = await db.select({ ok: loop.okChanges }).from(loop).where(eq(loop.id, loopId));
  return !!l?.ok.includes(tool);
}

// The named outputs of an answer. One with nothing at its path is left out
// and noted: the step did run, and only a step that needs it should fail.
export function pickOutputs(step: Pick<WorkflowStep, "outputs">, data: unknown): { output: Record<string, unknown>; note: string | null } {
  const output: Record<string, unknown> = {};
  const notes: string[] = [];
  let size = 0;
  for (const [name, path] of Object.entries(step.outputs ?? {})) {
    const v = readPath(data, path);
    if (v === undefined) {
      notes.push(`Nothing at "${path}" for ${name}.`);
      continue;
    }
    size += JSON.stringify(v).length;
    if (size > MAX_OUTPUT) notes.push(`${name} is too big to keep. Ask the app for less, or pick a smaller part.`);
    else output[name] = v;
  }
  return { output, note: notes.join(" ") || null };
}

// Undoes the finished steps that say how, last one first.
async function undo(lock: Lock, run: RunRow): Promise<void> {
  const steps = run.steps as WorkflowStep[];
  const rows = await stepRunsOf(run.id);
  for (const row of [...rows].reverse()) {
    const how = steps[row.position]?.compensate;
    if (!how) continue;
    if (row.status === "undoing") {
      await keepRow(run.id, row.position, row.stepId, { status: "undo_failed", note: `Zeqqat restarted while undoing this. It may or may not be undone.` });
      continue;
    }
    if (row.status !== "ok") continue;
    const failed = (why: string) => keepRow(run.id, row.position, row.stepId, { status: "undo_failed", note: why.slice(0, 1500) });
    const caller = await callerOfRun(run);
    if ("gone" in caller) {
      await failed(caller.gone);
      continue;
    }
    const r = await resolveCall(await reachableInstances(caller.ctx), run.picks, how.calls, steps[row.position].instance);
    if (!r.ok) {
      await failed(r.text);
      continue;
    }
    if (r.endpoint.kind !== "read" && !(await mayChange(run.loopId, changeKey(r.endpoint)))) {
      await failed(`Not undone: the user hasn't said this loop may run ${r.endpoint.name}.`);
      continue;
    }
    const missing: string[] = [];
    const inputs = fill(how.inputs ?? {}, scopeFor(run, rows), missing) as Record<string, unknown>;
    if (missing.length) {
      await failed(nothingFor(missing));
      continue;
    }
    const res = await send(caller.ctx, r, inputs, DEFAULT_TRIES, async () => {
      if (!(await lock.save({}))) return false;
      await keepRow(run.id, row.position, row.stepId, { status: "undoing" });
      return true;
    });
    if (!res.ok && res.text === LOST) return;
    if (res.ok) await keepRow(run.id, row.position, row.stepId, { status: "undone", note: `Undone with ${r.endpoint.name}.` });
    else await failed(res.sent === "maybe" ? `${res.text} It may or may not be undone.` : res.text);
  }
  await lock.save({ status: "failed", finishedAt: new Date() });
}

// ---------------------------------------------------------------------------
// Taking over what a stopped server left behind, and polls that are due
// ---------------------------------------------------------------------------

export async function driveDueRuns(): Promise<number> {
  const now = new Date();
  const due = await db
    .select({ id: workflowRun.id })
    .from(workflowRun)
    .where(
      and(
        inArray(workflowRun.status, ["running", "undoing"]),
        lte(workflowRun.nextCheckAt, now),
        or(isNull(workflowRun.lockedUntil), lt(workflowRun.lockedUntil, now)),
      ),
    )
    .orderBy(asc(workflowRun.nextCheckAt))
    .limit(10);
  for (const r of due) void drive(r.id);
  return due.length;
}

let poller: ReturnType<typeof setInterval> | null = null;

// Started once per server (instrumentation.ts).
export function startWorkflowPoller(): void {
  if (poller) return;
  let busy = false;
  poller = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await driveDueRuns();
    } catch (err) {
      console.error("[zeqqat] looking for workflow runs failed:", err);
    } finally {
      busy = false;
    }
  }, POLLER_MS);
  poller.unref?.();
}

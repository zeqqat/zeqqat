import { and, asc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "../../../db";
import { loop, loopAutoLap, loopLap } from "../../../db/schema";
import { newId } from "../../id";
import type { McpContext } from "../../mcp-auth";
import { reachableInstances } from "../../mcp-context";
import { dollars } from "../../paid/settings";
import { resolveRequest } from "../../requests";
import { callerOfRun } from "../../workflows/caller";
import { latestRun, stepRunsOf, stopRuns, type RunStatus } from "../../workflows/engine";
import type { LoopDefinition, LoopStep } from "../definition";
import { defAt, lapLine, reasonFor, scopeOf, statesOf, toolLoop } from "../runtime";
import { getLoopById, lapsOf, lessonsOf, type FullLapRow, type LoopWithOwner } from "../store";
import { affordable, askModel, tooLong, type Message, type ToolCall } from "./chat";
import { askText, modelName, modelOf, type Ask, type AutoRow, type PayWith } from "./schedule";
import { giveBackLost, holdFor, purseFor, settle } from "./pay";
import { gaveText, lastText, opening, stepText } from "./prompt";
import { changeIn, CHECKED, DONE, FINISH, LEAVE, runKind, runTool, toolsFor } from "./tools";

// Runs a lap with nobody there. It does what a person's own agent does, in
// the same order and through the same zeqqat_loop actions: workflow steps
// run on the engine, AI steps go to the model the person picked, and the
// lap is closed with its KPI, summary and lessons.
//
// Promises the code below keeps:
//   1. No wider access. Every call goes through the executor as the person
//      who set the schedule, looked up again each time. A change the loop
//      wasn't allowed yet waits for that person, and deletes aren't offered.
//   2. Never over the limit. Before each question to the model, the most it
//      can cost has to fit in what is left of the lap's limit.
//   3. Nothing is sent twice. What is under way is written down first, so a
//      restart goes on from there, and a change that was going out is called
//      unclear instead of being sent again.
//   4. It never hangs. A lap ends, or waits for a person and costs nothing.

const LEASE_MS = 45_000;
const HEARTBEAT_MS = 10_000;
// A lap at work longer than this is going nowhere.
const MAX_ACTIVE_MS = 60 * 60_000;
const MAX_TURNS = 60;
const MAX_NUDGES = 4;
// How often a busy model is asked again: soon at first, then every 3 minutes.
const MAX_BUSY = 6;
const MAX_RESULT = 24_000;
// A question nobody answers ends its lap after this long, so the loop can go
// on and what the lap read isn't kept.
const MAX_WAIT_MS = 14 * 24 * 3600_000;

type Went = { go: "on" } | { go: "wait"; ms: number } | { go: "rest" };
const ON: Went = { go: "on" };
const REST: Went = { go: "rest" };

export const needsModel = (def: LoopDefinition, leave: string[] = []) => def.steps.some((s) => s.type === "check" || (s.type === "ai" && !leave.includes(s.id)));

class Lock {
  readonly id = newId();
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(private lapId: string) {}

  async take(): Promise<AutoRow | null> {
    const now = new Date();
    const [row] = await db
      .update(loopAutoLap)
      .set({ lockId: this.id, lockedUntil: new Date(now.getTime() + LEASE_MS) })
      .where(and(eq(loopAutoLap.lapId, this.lapId), eq(loopAutoLap.status, "working"), or(isNull(loopAutoLap.lockedUntil), lt(loopAutoLap.lockedUntil, now))))
      .returning();
    if (!row) return null;
    this.timer = setInterval(() => void this.save({}).catch(() => {}), HEARTBEAT_MS);
    this.timer.unref?.();
    return row;
  }

  // Null when the lap was taken over or ended meanwhile: then nothing more
  // may be done for it.
  async save(set: Partial<typeof loopAutoLap.$inferInsert>): Promise<AutoRow | null> {
    const [row] = await db
      .update(loopAutoLap)
      .set({ lockedUntil: new Date(Date.now() + LEASE_MS), ...set })
      .where(and(eq(loopAutoLap.lapId, this.lapId), eq(loopAutoLap.lockId, this.id), eq(loopAutoLap.status, "working")))
      .returning();
    return row ?? null;
  }

  async drop() {
    if (this.timer) clearInterval(this.timer);
    await db.update(loopAutoLap).set({ lockId: null, lockedUntil: null }).where(and(eq(loopAutoLap.lapId, this.lapId), eq(loopAutoLap.lockId, this.id)));
  }
}

class Lost extends Error {}

const driving = new Map<string, Promise<void>>();

// Works on a lap until it ends, waits for someone, or is left for later.
export function driveLap(lapId: string): Promise<void> {
  const now = driving.get(lapId);
  if (now) return now;
  const p = work(lapId)
    .catch((err) => console.error(`[zeqqat] scheduled lap ${lapId} stopped on an error:`, err))
    .finally(() => driving.delete(lapId));
  driving.set(lapId, p);
  return p;
}

async function work(lapId: string): Promise<void> {
  const lock = new Lock(lapId);
  let row = await lock.take();
  if (!row) return;
  try {
    // A question that was out when Zeqqat stopped may have been charged.
    if (row.pending) row = await must(lock.save({ spent: row.spent + row.pending, pending: 0 }));
    for (;;) {
      const went = await once(lock, row);
      if (went.go === "rest") return;
      if (went.go === "wait") {
        await lock.save({ nextCheckAt: new Date(Date.now() + went.ms) });
        return;
      }
      row = await must(lock.save({}));
    }
  } catch (err) {
    if (err instanceof Lost) return;
    console.error(`[zeqqat] scheduled lap ${lapId}:`, err);
    const now = await lock.save({});
    if (now) await new Turn(lock, now).fail("Zeqqat hit an error of its own and stopped this lap.");
  } finally {
    await lock.drop();
  }
}

async function must(saved: Promise<AutoRow | null>): Promise<AutoRow> {
  const row = await saved;
  if (!row) throw new Lost();
  return row;
}

async function once(lock: Lock, row: AutoRow): Promise<Went> {
  return new Turn(lock, row).go();
}

// One move of a lap: a workflow step, one question to the model, or one call
// the model asked for. Each is saved before the next.
class Turn {
  private l!: LoopWithOwner;
  private lap!: FullLapRow;
  private def!: LoopDefinition;
  private ctx!: McpContext;
  constructor(
    private lock: Lock,
    private row: AutoRow,
  ) {}

  private get messages(): Message[] {
    return this.row.messages as Message[];
  }
  private async save(set: Partial<typeof loopAutoLap.$inferInsert>) {
    this.row = await must(this.lock.save(set));
  }
  private add(...m: Message[]) {
    return [...this.messages, ...m];
  }
  private act(args: Record<string, unknown>) {
    return toolLoop(this.ctx, { lap: this.row.lapId, ...args });
  }

  private async load(): Promise<"ok" | "over" | { gone: string }> {
    const [lap] = await db.select().from(loopLap).where(eq(loopLap.id, this.row.lapId));
    const l = lap ? await getLoopById(lap.loopId) : null;
    if (!lap || !l || lap.status !== "running") return "over";
    this.lap = lap;
    this.l = l;
    this.def = (await defAt(l.id, lap.version)) ?? l.def;
    const gone = "The access this schedule was saved with is gone. Save the schedule again to go on.";
    if (!lap.userId || !lap.workspaceId || !lap.connectionId) return { gone };
    const reason = reasonFor(l.name);
    const requestId = await resolveRequest({ userId: lap.userId, oauthClientId: null, connectionId: lap.connectionId, reason, model: modelName(this.row) });
    const c = await callerOfRun({ connectionId: lap.connectionId, workspaceId: lap.workspaceId, userId: lap.userId, grantId: null, oauthClientId: null, reason, requestId, lapId: lap.id });
    if ("gone" in c) return { gone };
    this.ctx = c.ctx;
    return "ok";
  }

  async go(): Promise<Went> {
    const how = await this.load();
    // Closed by someone else: dropped for a new lap, or its loop deleted.
    if (how === "over") return this.over();
    if (how !== "ok") return this.fail(how.gone);
    if (this.l.status === "paused") return this.fail("The loop was paused while this lap ran.", "stopped");
    if (Date.now() - this.row.activeSince.getTime() > MAX_ACTIVE_MS) return this.fail("This lap took over an hour, so Zeqqat stopped it.");

    const step = this.def.steps[this.row.step];
    if (!step) return needsModel(this.def, this.row.leave) ? this.talk(null) : this.closeAlone();
    if (step.type === "workflow") return this.workflow(step);
    if (step.type === "ai" && this.row.leave.includes(step.id)) {
      return this.rest({ kind: "your_ai", step: step.id, why: `"${step.title}" is set to be done by your own AI.` });
    }
    return this.talk(step);
  }

  // ---------- workflow steps ----------

  private async workflow(step: LoopStep): Promise<Went> {
    const before = await latestRun(this.lap.id, step.id);
    // Starts it, or waits for the one under way. One that failed isn't
    // started again: the engine already tried what was safe to try.
    if (!before || before.status === "running" || before.status === "undoing") await this.act({ action: "step", step: step.id });
    const run = await latestRun(this.lap.id, step.id);
    if (!run) return this.fail(`"${step.title}" couldn't be started.`);
    const status = run.status as RunStatus;
    if (status === "running" || status === "undoing") return { go: "wait", ms: 5_000 };
    if (status === "needs_ok") return this.rest({ kind: "workflow", step: step.id, question: run.question ?? `Go on with "${step.title}"?` });
    if (status === "unsure") return this.rest({ kind: "unsure", step: step.id, question: run.error ?? `One call of "${step.title}" may or may not have gone through.` });
    if (status !== "done") return this.fail(`"${step.title}" failed. ${run.error ?? ""}`.trim());
    const at = this.row.step;
    const messages = needsModel(this.def, this.row.leave) ? this.add({ role: "user", content: gaveText(step, at, run, await stepRunsOf(run.id)) }) : this.messages;
    await this.save({ step: at + 1, messages });
    return ON;
  }

  // ---------- steps for the model ----------

  // step is null once all are done: then it closes the lap.
  private async talk(step: LoopStep | null): Promise<Went> {
    const instances = await reachableInstances(this.ctx);
    if (!this.messages.some((m) => m.role === "system")) {
      const laps = (await lapsOf(this.l.id, 4)).filter((x) => x.id !== this.lap.id && x.status !== "running").slice(0, 3);
      const o = opening({ l: this.l, def: this.def, lap: this.lap.number, lessons: await lessonsOf(this.l.id, { limit: 10 }), laps, instances, lapLine: (x) => lapLine(x, this.def.kpi.unit) });
      await this.save({ messages: [{ role: "system", content: o.system }, { role: "user", content: o.first }, ...this.messages] });
    }
    const open = openCall(this.messages);
    if (open) return this.call(open, step);
    if (this.row.told !== this.row.step) {
      const scope = scopeOf(this.lap, this.def, await statesOf(this.lap, this.def));
      const content = step ? stepText(this.def, step, this.row.step, scope) : lastText(this.def);
      await this.save({ told: this.row.step, messages: this.add({ role: "user", content }) });
    }
    return this.ask();
  }

  // One question to the model, paid for only if all of it fits the limit.
  private async ask(): Promise<Went> {
    const model = modelOf(this.row);
    if (!model) return this.fail("No model is picked for this loop's AI steps. Pick one on its schedule.");
    if (this.row.turns >= MAX_TURNS) return this.fail(`${model.name} went on for ${MAX_TURNS} turns without finishing. A stronger model may do better.`);
    const purse = await purseFor({ payWith: this.row.payWith as PayWith, instanceId: this.row.instanceId, workspaceId: this.ctx.workspaceId, orgSlug: this.ctx.organizationSlug });
    if ("no" in purse) return this.fail(purse.no);
    if (this.row.payWith === "credits" && !this.row.workId) {
      const amount = this.row.limit - this.row.spent;
      if (amount <= 0) return this.overLimit();
      const held = await holdFor({ organizationId: this.ctx.organizationId, workspaceId: this.ctx.workspaceId, loopId: this.l.id, userId: this.lap.userId!, title: `Lap ${this.lap.number} of "${this.l.name}"`, model: model.id, amount });
      if ("no" in held) return this.fail(held.no);
      await this.save({ workId: held.workId });
    }
    const tools = await toolsFor(this.ctx, await reachableInstances(this.ctx));
    if (tooLong(model, this.messages, tools)) return this.fail(`This lap has more to read than ${model.name} can hold. Pick a model with more room, or have the loop's steps fetch less.`);
    // The limit is in what the person pays; the model is paid in its price.
    const factor = purse.price(1_000_000) / 1_000_000;
    const fits = affordable(model, this.messages, tools, Math.floor((this.row.limit - this.row.spent) / factor));
    if (!fits) return this.overLimit();

    await this.save({ pending: purse.price(fits.most), turns: this.row.turns + 1 });
    const r = await askModel({ ...purse, model, messages: this.messages, tools, maxTokens: fits.maxTokens });
    if (r.is === "refused") {
      await this.save({ pending: 0 });
      return this.fail(r.why);
    }
    if (r.is === "busy") {
      // Nothing came back, so nothing is known to have been charged, except
      // when it just took too long.
      const busy = this.row.nudges + 1;
      await this.save({ pending: 0, spent: this.row.spent + (r.why.includes("in time") ? this.row.pending : 0), nudges: busy });
      if (busy > MAX_BUSY) return this.fail(`${r.why} Zeqqat tried ${busy} times.`);
      return { go: "wait", ms: busy <= 2 ? busy * 10_000 : 180_000 };
    }
    const messages = this.add(r.message);
    const quiet = !r.message.tool_calls?.length;
    const nudges = quiet ? this.row.nudges + 1 : 0;
    await this.save({
      pending: 0,
      spent: this.row.spent + purse.price(r.cost),
      nudges,
      messages: quiet ? [...messages, { role: "user", content: r.cut ? "That was cut off: it was too long. Say it shorter, in a tool call." : "Nobody reads plain text here. Use the tools, and report the step with the one you were told to call." }] : messages,
    });
    if (nudges > MAX_NUDGES) return this.fail(`${model.name} answered without doing the step. Another model may do better.`);
    return ON;
  }

  private overLimit(): Promise<Went> {
    return this.fail(`Stopped before it could cost more than your limit of ${dollars(this.row.limit)} a lap. Raise the limit or pick a cheaper model.`);
  }

  private async answer(call: ToolCall, content: string, more: Partial<typeof loopAutoLap.$inferInsert> = {}): Promise<Went> {
    let messages = this.add({ role: "tool", tool_call_id: call.id, content });
    // Calls it sent along with the one that ended the step belong to none.
    if (more.step !== undefined) messages = closeCalls(messages);
    await this.save({ sending: null, messages, ...more });
    return ON;
  }

  // One call the model made.
  private async call(call: ToolCall, step: LoopStep | null): Promise<Went> {
    const name = call.function.name;
    let args: Record<string, unknown>;
    try {
      const a = JSON.parse(call.function.arguments || "{}");
      if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error();
      args = a;
    } catch {
      return this.answer(call, "Those arguments aren't valid JSON. Send the call again.");
    }
    if (this.row.sending === call.id) {
      return this.answer(call, "Zeqqat restarted while this was being sent, so it may or may not have gone through. Look with a read tool before doing it again.");
    }

    if (name === DONE) {
      if (step?.type !== "ai") return this.answer(call, `You weren't asked for an AI step. ${step ? `Call ${CHECKED}.` : `Call ${FINISH}.`}`);
      const r = await this.act({ action: "step", step: step.id, result: args.result ?? {} });
      if (!r.ok) return this.answer(call, r.text);
      return this.answer(call, "Kept.", { step: this.row.step + 1 });
    }
    if (name === CHECKED) {
      if (step?.type !== "check") return this.answer(call, "You weren't asked about a human check.");
      if (args.fires !== true) return this.answer(call, "Then nobody is asked.", { step: this.row.step + 1 });
      const question = typeof args.question === "string" ? args.question.trim() : "";
      if (!question) return this.answer(call, "The rule is true, so question is needed: what to ask the person.");
      const r = await this.act({ action: "step", step: step.id, question });
      if (!r.ok) return this.answer(call, r.text);
      return this.rest({ kind: "check", step: step.id, question: question.slice(0, 1500), call: call.id });
    }
    if (name === LEAVE) {
      if (!step) return this.answer(call, `All steps are done. Call ${FINISH}.`);
      const why = typeof args.why === "string" && args.why.trim() ? args.why.trim().slice(0, 1500) : `"${step.title}" can't be done inside Zeqqat.`;
      await this.answer(call, "Left to the person.");
      return this.rest({ kind: "your_ai", step: step.id, why });
    }
    if (name === FINISH) {
      const early = step !== null;
      if (early && args.status !== "stopped" && args.status !== "failed") return this.answer(call, `Steps are left, so the lap isn't done. Do step ${this.row.step + 1}, or close it with status "stopped" or "failed" and say why.`);
      const { summary, status, kpi, kpiNote, lessons, dropLessons } = args;
      const r = await this.act({ action: "finish", summary, status, kpi, kpiNote, lessons, dropLessons, model: modelName(this.row) });
      return r.ok ? this.over() : this.answer(call, r.text);
    }

    const kind = runKind(name);
    if (kind && kind !== "read") {
      const change = await changeIn(kind, args, await reachableInstances(this.ctx));
      if (change && !this.l.okChanges.includes(change.key) && !this.row.approved.includes(call.id)) {
        return this.rest({ kind: "change", step: step?.id ?? "", question: `Run ${change.text}?`, call: call.id, tool: change.key, inputs: args.inputs ?? {} });
      }
      if (change) await this.save({ sending: call.id });
    }
    const r = await runTool(this.ctx, name, args);
    if (!r) return this.answer(call, `There is no tool called ${name}.`);
    return this.answer(call, r.text.length > MAX_RESULT ? `${r.text.slice(0, MAX_RESULT)}\n[cut: ask for less to see the rest]` : r.text);
  }

  // ---------- the end, or a rest ----------

  // A loop with no step for an AI: what ran is the whole story.
  private async closeAlone(): Promise<Went> {
    const ran = this.def.steps.filter((s) => s.type === "workflow");
    const left = this.def.steps.length - ran.length;
    const r = await this.act({ action: "finish", summary: `Zeqqat ran ${ran.map((s) => `"${s.title}"`).join(", ")}. Every call went through.${left ? "" : " There was nothing in this lap for an AI."}` });
    return r.ok ? this.over() : this.fail(r.text);
  }

  async fail(why: string, status: "failed" | "stopped" = "failed"): Promise<Went> {
    if (!this.ctx) await this.load().catch(() => "over");
    const closed = this.ctx ? (await this.act({ action: "finish", status, summary: why, model: modelName(this.row) })).ok : false;
    // Without its access nothing can be read for it any more, so the lap is
    // closed by hand.
    if (!closed) {
      await db.update(loopLap).set({ status, summary: why, finishedAt: new Date() }).where(and(eq(loopLap.id, this.row.lapId), eq(loopLap.status, "running")));
      await stopRuns(this.row.lapId);
      await db
        .update(loop)
        .set({ lapCount: sql`(select count(*) from loop_lap where loop_id = ${this.row.loopId} and status in ('done','failed','stopped'))`, lastLapAt: new Date() })
        .where(eq(loop.id, this.row.loopId));
    }
    return this.over();
  }

  private async over(): Promise<Went> {
    // What it read in the person's apps was for this lap only.
    await this.pay({ status: "over", finishedAt: new Date(), ask: null, messages: [] });
    return REST;
  }

  private async rest(ask: Ask): Promise<Went> {
    await this.pay({ status: "waiting", ask, nextCheckAt: new Date(Date.now() + MAX_WAIT_MS) });
    return REST;
  }

  // Takes what the lap cost so far from the Zeqqat balance and gives the
  // rest of what was set aside back, so nothing is held while it waits.
  private async pay(set: Partial<typeof loopAutoLap.$inferInsert>) {
    const spent = this.row.spent + this.row.pending;
    if (this.row.workId) await settle(this.row.workId, spent - this.row.charged);
    await this.save({ ...set, spent, pending: 0, charged: this.row.workId ? spent : this.row.charged, workId: null, sending: null });
  }
}

// The call the model made that has no answer yet.
export function openCall(messages: Message[]): ToolCall | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "assistant") continue;
    const answered = new Set(messages.slice(i + 1).flatMap((x) => (x.role === "tool" ? [x.tool_call_id] : [])));
    return m.tool_calls?.find((c) => !answered.has(c.id)) ?? null;
  }
  return null;
}

// Every call needs an answer before anything else is said.
function closeCalls(messages: Message[]): Message[] {
  const open = openCall(messages);
  return open ? closeCalls([...messages, { role: "tool", tool_call_id: open.id, content: "Not run: the step was over. Make one call at a time." }]) : messages;
}

// ---------- a person's answer ----------

export type Answer = { yes: boolean; always?: boolean; text?: string; nobody?: boolean };

// Sets a waiting lap going again. Only for the person whose access it uses:
// the caller checks that. False: it no longer waits for this.
export async function answerLap(lapId: string, a: Answer): Promise<boolean> {
  const [row] = await db.select().from(loopAutoLap).where(and(eq(loopAutoLap.lapId, lapId), eq(loopAutoLap.status, "waiting")));
  const ask = row?.ask as Ask | null;
  if (!row || !ask) return false;
  const said = (a.text ?? "").trim().slice(0, 500);
  const words = `${a.yes ? "Yes" : "No"}${said ? `. ${said}` : ""}`;
  const messages = row.messages as Message[];
  const set: Partial<typeof loopAutoLap.$inferInsert> = { status: "working", ask: null, nextCheckAt: new Date(), activeSince: new Date(), turns: 0, nudges: 0, lockId: null };
  const tell = (call: string, content: string) => {
    const told: Message[] = [...messages, { role: "tool", tool_call_id: call, content }];
    set.messages = ask.kind === "check" ? closeCalls(told) : told;
  };
  const turn = { action: "step", lap: lapId, step: ask.step } as Record<string, unknown>;
  let stop: string | null = null;
  let act: Record<string, unknown> | null = null;
  if (a.nobody) {
    stop = `Nobody answered for two weeks, so Zeqqat ended this lap. It was waiting for: ${askText(ask)}`;
  } else if (ask.kind === "check") {
    act = { ...turn, answer: words };
    tell(ask.call, `The person was asked and said: "${words}". Go by that in the steps that follow.`);
    set.step = row.step + 1;
  } else if (ask.kind === "change") {
    if (a.yes) set.approved = [...row.approved, ask.call];
    else tell(ask.call, `The person said no to this${said ? `: "${said}"` : ""}. Nothing was sent. Go on without it, or close the lap if it makes no sense without.`);
  } else if (ask.kind === "workflow") {
    if (a.yes) act = { ...turn, ok: true };
    else stop = `You said no to: ${ask.question}`;
  } else if (ask.kind === "unsure") {
    act = { ...turn, unsure: a.yes ? "sent" : "not_sent" };
  } else {
    stop = "You stopped this lap before its last steps were done.";
  }
  // Held until the answer is on the lap itself, so no poller goes on without it.
  if (act || stop) set.lockedUntil = new Date(Date.now() + LEASE_MS);
  else set.lockedUntil = null;
  const [taken] = await db.update(loopAutoLap).set(set).where(and(eq(loopAutoLap.lapId, lapId), eq(loopAutoLap.status, "waiting"))).returning();
  if (!taken) return false;
  if (ask.kind === "change" && a.yes && a.always) {
    const l = await getLoopById(row.loopId);
    if (l) await db.update(loop).set({ okChanges: [...new Set([...l.okChanges, ask.tool])] }).where(eq(loop.id, l.id));
  }
  if (act || stop) {
    await afterAnswer(lapId, act ?? { action: "finish", lap: lapId, status: "stopped", summary: stop, model: modelName(row) });
    await db.update(loopAutoLap).set({ lockedUntil: null }).where(and(eq(loopAutoLap.lapId, lapId), isNull(loopAutoLap.lockId)));
  }
  void driveLap(lapId);
  return true;
}

async function afterAnswer(lapId: string, act: Record<string, unknown>) {
  const [lap] = await db.select().from(loopLap).where(eq(loopLap.id, lapId));
  if (!lap?.userId || !lap.workspaceId || !lap.connectionId) return;
  const c = await callerOfRun({ connectionId: lap.connectionId, workspaceId: lap.workspaceId, userId: lap.userId, grantId: null, oauthClientId: null, reason: null, requestId: null, lapId });
  if ("gone" in c) return;
  await toolLoop(c.ctx, act);
}

// ---------- laps left behind, and ones asked to come back later ----------

export async function driveDueLaps(): Promise<void> {
  const now = new Date();
  const due = await db
    .select({ id: loopAutoLap.lapId })
    .from(loopAutoLap)
    .where(and(eq(loopAutoLap.status, "working"), lte(loopAutoLap.nextCheckAt, now), or(isNull(loopAutoLap.lockedUntil), lt(loopAutoLap.lockedUntil, now))))
    .orderBy(asc(loopAutoLap.nextCheckAt))
    .limit(10);
  for (const r of due) void driveLap(r.id);
  const left = await db.select({ id: loopAutoLap.lapId }).from(loopAutoLap).where(and(eq(loopAutoLap.status, "waiting"), lte(loopAutoLap.nextCheckAt, now))).limit(10);
  for (const r of left) await answerLap(r.id, { yes: false, nobody: true });
  const held = await db.select({ id: loopAutoLap.workId }).from(loopAutoLap).where(and(inArray(loopAutoLap.status, ["working", "waiting"]), isNotNull(loopAutoLap.workId)));
  await giveBackLost(held.map((h) => h.id!));
}

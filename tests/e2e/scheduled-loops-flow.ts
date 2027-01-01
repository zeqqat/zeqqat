// Laps Zeqqat runs by itself (lib/loops/auto), end to end: they start when
// they are due, a model does the thinking, and they stop where a person is
// needed. A real Postgres, the real executor and workflow engine, against a
// stand-in for OpenRouter that is both the app the loops use and the model
// they think with. What the model says is written below. Nothing here
// reaches OpenRouter or costs anything.
//
//   pnpm exec tsx tests/e2e/scheduled-loops-flow.ts
//
// tests/e2e/scheduled-loops.spec.ts runs it in CI.

import { assert, openFlow, runFlow } from "./flow-setup";
import { CHEAP, DEAR, openRouterStandIn, type Json, type Say } from "./openrouter-stand-in";

const KEY = `sk-or-v1-${"0c".repeat(32)}`;
const ZEQQAT_KEY = `sk-or-v1-${"0d".repeat(32)}`;
// What the model says next, and everything it was asked.
const script: Say[] = [];
const asked: { key: string; body: Json }[] = [];
// Calls to the app's own tools.
const got: string[] = [];

const READ_KEY = { id: "read", title: "Read the key", type: "workflow", steps: [{ id: "key", calls: "openrouter.getCurrentKey", outputs: { left: "data.limit_remaining" } }] };
const THINK = { id: "think", title: "Say how it stands", type: "ai", instructions: "Say in a sentence how much is left." };
const IMAGE = { model: "google/gemini-nano-banana-3", prompt: "A red bicycle" };

async function main() {
  const { server, url } = await openRouterStandIn({
    keys: [KEY, ZEQQAT_KEY],
    say: (key, body) => {
      asked.push({ key, body });
      // 400: the test has nothing more for it to say.
      return script.shift() ?? { status: 400 };
    },
    onCall: (c) => got.push(c),
  });
  const flow = await openFlow({ port: 54361, slug: "openrouter", url, key: KEY, alias: "studio" });
  const { db, s, ctx } = flow;
  const { and, desc, eq } = await import("drizzle-orm");
  const { createLoop, getLoopById } = await import("../../lib/loops/store");
  const { parseDefinition } = await import("../../lib/loops/definition");
  const { toolLoop } = await import("../../lib/loops/runtime");
  const { saveSchedule, scheduleOf, openAutoLap } = await import("../../lib/loops/auto/schedule");
  const { startDueLaps } = await import("../../lib/loops/auto/start");
  const { answerLap, driveDueLaps, driveLap } = await import("../../lib/loops/auto/lap");
  const { listModels, infoOf } = await import("../../lib/loops/auto/models");
  const { balanceOf } = await import("../../lib/paid/ledger");
  const { priceOf } = await import("../../lib/paid/settings");
  const [inst] = await db.select().from(s.instance);
  const models = (await listModels(url))!;
  const org = ctx.organizationId;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  type Opts = { payWith?: "none" | "key" | "credits"; model?: string; lap?: number; month?: number; leave?: string[]; pauseAfter?: number };
  let n = 0;
  async function loopOf(steps: unknown[], o: Opts = {}, kpi: Json = { name: "Dollars left", aim: "up" }) {
    const parsed = parseDefinition({ trigger: { type: "interval", every: "Every hour" }, steps, kpi, pauseAfterBadLaps: o.pauseAfter ?? 10 }, "growth");
    if (!parsed.ok) throw new Error(`FAIL: ${JSON.stringify(parsed)}`);
    const row = await createLoop({ organizationId: org, workspaceId: ctx.workspaceId, userId: ctx.userId, name: `Loop ${++n}`, description: "", kind: "growth", definition: parsed.def, whatChanged: "First version.", why: "Test." } as Parameters<typeof createLoop>[0]);
    const payWith = o.payWith ?? "key";
    const model = payWith === "credits" ? "light" : (o.model ?? CHEAP);
    await saveSchedule({
      loopId: row.id, userId: ctx.userId!, workspaceId: ctx.workspaceId, connectionId: ctx.connectionId, timeZone: "UTC", when: { every: "hours", hours: 1 }, payWith,
      instanceId: payWith === "key" ? inst.id : null, model: payWith === "none" ? null : model, modelInfo: payWith === "none" ? null : infoOf(models.find((m) => m.id === (o.model ?? CHEAP))!),
      leave: o.leave ?? [], lapLimit: o.lap ?? 500_000, monthLimit: o.month ?? 5_000_000,
    });
    return row.id;
  }
  const autoOf = async (loopId: string) => {
    const [r] = await db.select({ a: s.loopAutoLap, lap: s.loopLap }).from(s.loopAutoLap).innerJoin(s.loopLap, eq(s.loopLap.id, s.loopAutoLap.lapId)).where(eq(s.loopAutoLap.loopId, loopId)).orderBy(desc(s.loopLap.number)).limit(1);
    return r;
  };
  const laps = async (loopId: string) => (await db.select().from(s.loopLap).where(eq(s.loopLap.loopId, loopId))).length;
  // Until Zeqqat has nothing left to do on the newest lap by itself.
  const rested = async (loopId: string) => {
    for (let i = 0; i < 300; i++) {
      const r = await autoOf(loopId);
      if (r && r.a.status !== "working") return r;
      await sleep(100);
    }
    throw new Error(`FAIL: a lap never rests\n${JSON.stringify(await autoOf(loopId), null, 2)}`);
  };
  // Makes it due, as if its hour had come `ago` ms before now.
  const due = async (loopId: string, ago = 1000) => {
    await db.update(s.loopSchedule).set({ nextAt: new Date(Date.now() - ago) }).where(eq(s.loopSchedule.loopId, loopId));
    await startDueLaps();
  };
  // All the model was told, as of the last time it was asked.
  const told = () => JSON.stringify(asked.at(-1)!.body.messages);

  try {
    // ----- 1. Starting on time, with no AI at all -----
    const plain = await loopOf([READ_KEY], { payWith: "none" }, { name: "Dollars left", aim: "up", read: { calls: "openrouter.getCurrentKey", value: "data.limit_remaining" } });
    await startDueLaps();
    assert((await laps(plain)) === 0, "nothing starts before its time");
    await db.update(s.loopSchedule).set({ nextAt: new Date((Math.floor(Date.now() / 3600_000) - 3) * 3600_000) }).where(eq(s.loopSchedule.loopId, plain));
    await Promise.all([startDueLaps(), startDueLaps(), startDueLaps()]);
    const one = await rested(plain);
    assert((await laps(plain)) === 1 && one.lap.status === "done", "three servers looking at once start one lap, and it runs to the end", one.lap);
    assert(one.a.missed === 3 && Date.now() - one.a.dueAt.getTime() >= 3 * 3600_000, "one late lap makes up for the ones missed, and says so", one.a.missed);
    assert(one.lap.agent === "Zeqqat" && one.lap.model === null && Number(one.lap.kpiValue) === 4.25, "it is Zeqqat's lap, with the KPI read from the app", one.lap);
    assert(!asked.length && one.a.spent === 0 && got.length === 2, "no model was asked, so it cost nothing", got);
    const after = (await scheduleOf(plain))!;
    assert(after.nextAt > new Date() && after.nextAt.getMinutes() === 0 && !after.dueAt && !after.problem, "the next one is on the hour");
    await startDueLaps();
    assert((await laps(plain)) === 1, "and not sooner");

    // ----- 2. A model does the thinking -----
    const thinks = await loopOf([READ_KEY, THINK]);
    script.push(
      { call: ["zeqqat_search", { query: "key credit limit" }] },
      { call: ["zeqqat_read", { name: "getCurrentKey", instance: "studio", inputs: {} }] },
      // Two at once: the second belongs to a step that is over.
      { calls: [["step_done", { result: { said: "$4.25 is left." } }], ["zeqqat_read", { name: "getCurrentKey", instance: "studio", inputs: {} }]] },
      { text: "All done!" },
      { call: ["finish_lap", { summary: "$4.25 is left.", kpi: 4.25, lessons: [{ title: "The limit is monthly", note: "It starts again on the 1st." }] }] },
    );
    got.length = 0;
    await due(thinks);
    const two = await rested(thinks);
    assert(two.lap.status === "done" && two.lap.summary === "$4.25 is left." && Number(two.lap.kpiValue) === 4.25 && two.lap.model === "DeepSeek V4.1 Flash", "the lap is done, with the model's summary and number", { lap: two.lap, messages: two.a.messages });
    assert(asked.length === 5 && two.a.spent === 5_000, "what OpenRouter says each answer cost is added up", two.a.spent);
    assert(got.length === 2, "Zeqqat's own step called the app once, the model once", got);
    const first = asked[0].body;
    assert(asked.every((a) => a.key === KEY) && first.model === CHEAP && first.provider.data_collection === "deny", "it asks the picked model on the person's own account, and no one may keep the data");
    const tools = (first.tools as Json[]).map((t) => t.function.name);
    assert(tools.includes("zeqqat_edit") && !tools.includes("zeqqat_delete"), "deletes are never offered", tools);
    assert(JSON.stringify(first.messages).includes("4.25"), "it is told what Zeqqat's own step gave");
    for (const a of asked) {
      const m = a.body.messages as Json[];
      const open = m.flatMap((x) => (x.tool_calls ?? []) as Json[]).filter((c) => !m.some((x) => x.tool_call_id === c.id));
      assert(open.length === 0, "every call it made has its answer before it is asked again", open);
    }
    assert(!told().includes(KEY) && !(await flow.logs()).includes(KEY), "the key is in nothing that is said or kept");
    assert((two.a.messages as unknown[]).length === 0, "what it read isn't kept once the lap is over");
    const calls = await db.select().from(s.callLog).where(eq(s.callLog.loopLapId, two.lap.id));
    assert(calls.filter((c) => /current_?key/i.test(c.toolName)).length === 2 && calls.every((c) => c.userId === ctx.userId), "its calls are in Activity, as the person who set the schedule", calls.map((c) => c.toolName));
    const lessons = await db.select().from(s.loopLesson).where(eq(s.loopLesson.loopId, thinks));
    assert(lessons.length === 1, "its lesson is kept for the next lap");

    // ----- 3. A human check asks only when its rule is true -----
    const checks = await loopOf([READ_KEY, { id: "low", title: "Ask when it runs low", type: "check", rule: "Less than $5 is left" }, THINK]);
    script.push({ call: ["check_result", { fires: true, question: "$4.25 is left. Go on?" }] });
    await due(checks);
    const q = await rested(checks);
    assert(q.a.status === "waiting" && (q.a.ask as Json).question === "$4.25 is left. Go on?" && q.lap.status === "running", "a true rule stops the lap with the question", q.a.ask);
    assert((await getLoopById(checks))?.needsYou, "and the loop says it needs them");
    await due(checks);
    assert((await laps(checks)) === 1 && !(await scheduleOf(checks))!.problem, "no other lap starts while it waits");
    script.push({ call: ["step_done", { result: {} }] }, { call: ["finish_lap", { summary: "Went on.", kpi: 4.25 }] });
    assert(await answerLap(q.lap.id, { yes: true, text: "top up later" }), "the person answers");
    assert(!(await answerLap(q.lap.id, { yes: false })), "once");
    const answered = await rested(checks);
    assert(answered.lap.status === "done" && told().includes("Yes. top up later") && answered.lap.humanCheck?.answer === "Yes. top up later", "and the lap goes on knowing the answer", answered.lap);
    script.push({ call: ["check_result", { fires: false }] }, { call: ["step_done", { result: {} }] }, { call: ["finish_lap", { summary: "Fine.", kpi: 6 }] });
    await due(checks);
    const quiet = await rested(checks);
    assert(quiet.lap.number === 2 && quiet.lap.status === "done" && !quiet.lap.humanCheck, "a rule that isn't true asks nobody", quiet.lap);

    // ----- 4. A change nobody allowed yet -----
    const makes = await loopOf([{ id: "make", title: "Make a picture", type: "ai", instructions: "Make one." }]);
    const sent = () => got.filter((g) => g === "POST /images/jobs").length;
    const make: Say = { call: ["zeqqat_create", { name: "createImagesJobs", instance: "studio", inputs: IMAGE }] };
    script.push(make);
    await due(makes);
    const wants = await rested(makes);
    const ask = wants.a.ask as Json;
    assert(wants.a.status === "waiting" && ask.kind === "change" && ask.tool === "openrouter.createImagesJobs" && ask.inputs.prompt === "A red bicycle" && sent() === 0, "it stops before the change, shows it, and sends nothing", ask);
    script.push(make);
    await answerLap(wants.lap.id, { yes: false, text: "not this one" });
    const again = await rested(makes);
    assert(sent() === 0 && told().includes("not this one") && again.a.status === "waiting", "a no is passed on, and another try asks again");
    script.push({ call: ["step_done", { result: { id: "gen-1" } }] }, { call: ["finish_lap", { summary: "Made one.", kpi: 1 }] });
    await answerLap(wants.lap.id, { yes: true, always: true });
    const made = await rested(makes);
    assert(made.lap.status === "done" && sent() === 1, "a yes sends it, once", made.lap);
    script.push(make, { call: ["step_done", { result: {} }] }, { call: ["finish_lap", { summary: "Made another.", kpi: 2 }] });
    await due(makes);
    assert((await rested(makes)).lap.status === "done" && sent() === 2, "told every lap, the next one doesn't ask");

    // ----- 5. A restart in the middle -----
    const cut = await loopOf([{ id: "make", title: "Make a picture", type: "ai", instructions: "Make one." }]);
    script.push(make);
    await due(cut);
    const held = await rested(cut);
    const call = (held.a.ask as Json).call as string;
    // As it stands when a server dies with the change on its way and a
    // question to the model open.
    script.push({ call: ["finish_lap", { summary: "Unclear if it was made.", status: "stopped", kpi: 0 }] });
    await db.update(s.loopAutoLap).set({ status: "working", ask: null, approved: [call], sending: call, pending: 700, lockId: inst.id, lockedUntil: new Date(Date.now() + 60_000) }).where(eq(s.loopAutoLap.lapId, held.lap.id));
    await driveLap(held.lap.id);
    assert((await autoOf(cut)).a.status === "working", "a lap another server holds is left alone");
    await db.update(s.loopAutoLap).set({ lockedUntil: new Date(Date.now() - 1000), nextCheckAt: new Date(Date.now() - 1000) }).where(eq(s.loopAutoLap.lapId, held.lap.id));
    await driveDueLaps();
    const resumed = await rested(cut);
    assert(resumed.lap.status === "stopped" && sent() === 2 && told().includes("may or may not have gone through"), "once its lock runs out the lap goes on, and the change isn't sent again", resumed.lap);
    assert(resumed.a.spent === held.a.spent + 700 + 1_000, "what was under way counts as spent", resumed.a.spent);

    // ----- 6. What only the person's own AI can do -----
    const hands = await loopOf([READ_KEY, { id: "click", title: "Press the button", type: "ai", instructions: "In the browser." }], { payWith: "none", leave: ["click"] });
    const before = asked.length;
    await due(hands);
    const theirs = await rested(hands);
    assert(theirs.a.status === "waiting" && (theirs.a.ask as Json).kind === "your_ai" && asked.length === before, "a step left to their own AI stops the lap there, at no cost", theirs.a.ask);
    const open = await toolLoop(ctx, { action: "open", loop: `@ann/loop_${n}` });
    assert(open.ok && (open.data as Json).lap.id === theirs.lap.id && open.text.includes("4.25"), "their AI opens the loop and gets that lap, with what was done", open.text);
    assert((await autoOf(hands)).a.status === "handed" && !(await openAutoLap(hands)), "and Zeqqat lets go of it");
    await due(hands);
    assert((await laps(hands)) === 1 && (await scheduleOf(hands))!.problem?.includes("had lap 1 open"), "a lap of theirs isn't run over, and the one that didn't start is shown", (await scheduleOf(hands))!.problem);
    const fin = await toolLoop(ctx, { action: "finish", lap: theirs.lap.id, summary: "Pressed it.", kpi: 1, model: "Test AI" });
    assert(fin.ok, "their AI closes it", fin.text);

    // Nobody answers for two weeks.
    const alone = await loopOf([READ_KEY, { id: "click", title: "Press the button", type: "ai", instructions: "In the browser." }], { payWith: "none", leave: ["click"] });
    await due(alone);
    const waits = await rested(alone);
    await driveDueLaps();
    assert((await autoOf(alone)).a.status === "waiting", "a lap waits for as long as it takes");
    await db.update(s.loopAutoLap).set({ nextCheckAt: new Date(waits.a.nextCheckAt.getTime() - 14 * 24 * 3600_000) }).where(eq(s.loopAutoLap.lapId, waits.lap.id));
    await driveDueLaps();
    const ended = await rested(alone);
    assert(ended.lap.status === "stopped" && ended.lap.summary?.startsWith("Nobody answered for two weeks"), "up to two weeks, then it ends and says so", ended.lap.summary);

    // ----- 7. Limits -----
    const tight = await loopOf([THINK], { model: DEAR, lap: 10_000, month: 20_000 });
    const sofar = asked.length;
    await due(tight);
    const stopped = await rested(tight);
    assert(stopped.lap.status === "failed" && stopped.lap.summary?.includes("more than your limit of $0.01 a lap") && asked.length === sofar && stopped.a.spent === 0, "a question that could go over the lap's limit is never asked", stopped.lap.summary);
    const month = await loopOf([THINK], { lap: 20_000, month: 21_000 });
    script.push({ call: ["step_done", { result: {} }], cost: 0.002 }, { call: ["finish_lap", { summary: "Ok.", kpi: 1 }], cost: 0.002 });
    await due(month);
    assert((await rested(month)).a.spent === 4_000, "a lap within its limit runs");
    await due(month);
    assert((await laps(month)) === 1 && (await scheduleOf(month))!.problem?.includes("limit of $0.02"), "the next one could go over the month's, so it doesn't start, and says why", (await scheduleOf(month))!.problem);
    const broke = await loopOf([THINK], { pauseAfter: 2 });
    script.push({ status: 402 }, { status: 402 });
    await due(broke);
    assert((await rested(broke)).lap.summary === "The OpenRouter account has no credit left.", "an empty account is said as it is");
    await due(broke);
    await rested(broke);
    assert((await getLoopById(broke))?.status === "paused", "and two bad laps pause the loop, so it doesn't go on failing");
    await due(broke);
    assert((await laps(broke)) === 2, "a paused loop starts nothing");

    // ----- 8. Paid with Zeqqat credits -----
    Object.assign(process.env, {
      ZEQQAT_PAID: "1", ZEQQAT_PAID_PROVIDER: "openrouter", ZEQQAT_PAID_OPENROUTER_KEY: ZEQQAT_KEY, ZEQQAT_PAID_OPENROUTER_URL: url, ZEQQAT_PAID_MARGIN: "50",
      ZEQQAT_PAYSTACK_SECRET_KEY: "sk_test_x", ZEQQAT_PAYSTACK_URL: url, ZEQQAT_PAYSTACK_CURRENCY: "USD",
    });
    const credit = await loopOf([THINK], { payWith: "credits" });
    await due(credit);
    const poor = await rested(credit);
    assert(poor.lap.status === "failed" && poor.lap.summary?.includes("your Zeqqat balance has $0.00"), "with no balance it says so", poor.lap.summary);
    await db.insert(s.paidBalance).values({ organizationId: org, available: 1_000_000, held: 0 } as typeof s.paidBalance.$inferInsert);
    script.push({ call: ["step_done", { result: {} }], cost: 0.01 }, { call: ["finish_lap", { summary: "Ok.", kpi: 1 }], cost: 0.01 });
    const from = asked.length;
    await due(credit);
    const paid = await rested(credit);
    const price = 2 * priceOf(10_000, "openrouter", 50);
    const left = await balanceOf(org);
    assert(asked.slice(from).every((a) => a.key === ZEQQAT_KEY && a.body.model === CHEAP), "Zeqqat's own account asks, on the model of that level");
    assert(paid.lap.status === "done" && paid.a.spent === price && left.available === 1_000_000 - price && left.held === 0, "the balance pays what it cost with the margin, and nothing stays set aside", { left, price, spent: paid.a.spent });
    const work = await db.select().from(s.paidWork).where(and(eq(s.paidWork.kind, "loop"), eq(s.paidWork.status, "done")));
    assert(work.length === 1 && work[0].charged === price, "and the balance page has a line for it", work);

    // ----- 9. Its access is taken away -----
    await db.delete(s.membership).where(eq(s.membership.organizationId, org));
    await due(plain);
    assert((await laps(plain)) === 1 && !!(await scheduleOf(plain))!.problem, "without the person's access nothing runs, and it says so", (await scheduleOf(plain))!.problem);
    assert(script.length === 0, "the model said all it had to say", script);
  } catch (err) {
    // Said before the database goes: a lap still at work would crash on that.
    console.error(err);
    throw err;
  } finally {
    server.close();
    await flow.close();
  }
}

runFlow("scheduled loops", main);

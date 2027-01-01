// Zeqqat Studio's tools (@zeqqat/zeqqat_studio): make a video, an image or a
// voiceover, paid from the account's balance. lib/executor.ts sends its calls
// here instead of to an address, after the same checks as any other call.

import { and, asc, eq, inArray, lt, ne } from "drizzle-orm";
import { db } from "../../db";
import { paidWork } from "../../db/schema";
import { publicUrl } from "../env";
import { FileKeeper } from "../made-files";
import { balanceOf, finish, setAside, started, type Work } from "./ledger";
import { orderFrom, planFor } from "./products";
import { ask, check, type Answer } from "./providers";
import { dollars, paid, paidFor, priceOf, type PaidSettings, type Provider } from "./settings";

type Json = Record<string, unknown>;
export type StudioResult = { ok: true; data: Json; notes: string[] } | { ok: false; text: string; sent?: "refused" | "maybe" };

export type StudioCaller = { organizationId: string; organizationSlug: string; workspaceId: string; instanceId: string; userId: string | null };

const no = (text: string, sent?: "refused" | "maybe"): StudioResult => ({ ok: false, text, ...(sent ? { sent } : {}) });
const balancePage = (c: StudioCaller) => `${publicUrl().replace(/\/+$/, "")}/${c.organizationSlug}/balance`;

export async function runStudio(caller: StudioCaller, tool: string, inputs: Json): Promise<StudioResult> {
  const s = paidFor(caller.organizationSlug);
  if (!s) return no("Not made: paying through Zeqqat is switched off here. Connecting your own Vercel AI Gateway or OpenRouter still works.");
  if (tool === "getBalance") return balance(caller, s);
  if (tool === "getWork") return look(caller, s, String(inputs.id ?? ""));

  const order = orderFrom(tool, inputs);
  if ("refuse" in order) return no(`Not made: ${order.refuse}`);
  const plan = planFor(s.provider, order);
  const hold = priceOf(plan.most, s.provider, s.margin);
  const work = await setAside({ organizationId: caller.organizationId, workspaceId: caller.workspaceId, instanceId: caller.instanceId, userId: caller.userId, kind: order.kind, title: plan.title, provider: s.provider, model: plan.model, hold });
  if (!work) {
    const { available } = await balanceOf(caller.organizationId);
    return no(`Not made: this costs up to ${dollars(hold)}, and the balance has ${dollars(available)}. Stop and tell the person: only they decide whether to add money, at ${balancePage(caller)}`);
  }

  const files = new FileKeeper();
  let answer: Answer;
  try {
    answer = await ask(s, s.provider, order, plan.model, files.keep);
  } catch (err) {
    console.error("[zeqqat] studio: making something failed:", err);
    answer = { is: "unclear", why: "Zeqqat hit an error of its own." };
  }
  const now = await settle(s, work, answer, files);
  if (answer.is === "unclear") return no(`${answer.why} It is not clear whether it was made. Nothing was charged. Tell the person before trying again.`, "maybe");
  return said(caller, now);
}

// Puts an answer into the books. The files are kept before the money is
// taken: nobody pays for a link that doesn't open.
async function settle(s: PaidSettings, w: Work, a: Answer, files: FileKeeper): Promise<Work> {
  if (a.is === "working") return (await started(w.id, a.jobId, soon(w))) ?? w;
  if (a.is === "unclear") return finish(w.id, { status: "failed", error: a.why });
  if (a.is === "failed") {
    if (a.ours) console.error(`[zeqqat] studio can't make a ${w.kind}: ${a.ours}`);
    return finish(w.id, { status: "failed", error: a.why });
  }
  try {
    await files.save({ workspaceId: w.workspaceId, instanceId: w.instanceId });
  } catch (err) {
    console.error("[zeqqat] studio couldn't keep a file:", err);
    return finish(w.id, { status: "failed", error: "It was made, but Zeqqat couldn't keep it, so there is no link." });
  }
  // Where the provider doesn't say what it took, the list price: for all but
  // images that is what was set aside.
  const by = w.provider as Provider;
  const listed = w.kind === "image" ? priceOf(planFor(by, { kind: "image", prompt: "", images: [] }).usual, by, s.margin) : w.hold;
  const charge = a.cost === null ? listed : priceOf(a.cost, by, s.margin);
  if (charge > w.hold) console.warn(`[zeqqat] studio: ${w.title} on ${w.model} cost more than was set aside (${dollars(charge)} against ${dollars(w.hold)}). The price list in lib/paid/products.ts is out of date.`);
  return finish(w.id, { status: "done", charge, cost: a.cost, links: a.links, linksUntil: a.until });
}

// ---------- jobs that take a while ----------

const soon = (w: Pick<Work, "kind">) => new Date(Date.now() + (w.kind === "video" ? 20_000 : 5_000));
// After this a job counts as lost, and the money goes back.
const GIVE_UP_MS = 3 * 60 * 60 * 1000;
// A call that never came back: Zeqqat restarted while it was out.
const STARTING_MS = 10 * 60 * 1000;

async function lookAgain(s: PaidSettings, w: Work): Promise<Work> {
  if (w.status !== "working" || !w.jobId) return w;
  const files = new FileKeeper();
  const a = await check(s, { provider: w.provider, kind: w.kind, jobId: w.jobId, model: w.model }, files.keep);
  if (a.is === "working" || a.is === "unclear") {
    if (Date.now() - w.createdAt.getTime() > GIVE_UP_MS) return finish(w.id, { status: "failed", error: "It took too long and was given up on." });
    await db.update(paidWork).set({ nextCheckAt: soon(w) }).where(eq(paidWork.id, w.id));
    return w;
  }
  return settle(s, w, a, files);
}

async function look(caller: StudioCaller, s: PaidSettings, id: string): Promise<StudioResult> {
  const mine = /^[0-9a-f-]{36}$/i.test(id) ? await db.select().from(paidWork).where(and(eq(paidWork.id, id), eq(paidWork.organizationId, caller.organizationId))) : [];
  if (!mine.length) return no("There is no such work on this account. Use the id that makeVideo, makeImage or makeVoiceover gave.");
  return said(caller, await lookAgain(s, mine[0]));
}

// Finishes work nobody asks about any more, so its money doesn't stay set
// aside. A loop's laps settle their own (lib/loops/auto/pay.ts). Every server runs it; the ledger lets only one of them end a piece.
export async function finishOpenWork(): Promise<void> {
  const s = paid();
  if (!s) return;
  const stale = await db.select({ id: paidWork.id }).from(paidWork).where(and(eq(paidWork.status, "starting"), ne(paidWork.kind, "loop"), lt(paidWork.createdAt, new Date(Date.now() - STARTING_MS)))).limit(20);
  for (const w of stale) await finish(w.id, { status: "failed", error: "Zeqqat restarted while this was being asked for." });
  const due = await db.select().from(paidWork).where(and(inArray(paidWork.status, ["working"]), ne(paidWork.kind, "loop"), lt(paidWork.nextCheckAt, new Date()))).orderBy(asc(paidWork.nextCheckAt)).limit(20);
  for (const w of due) await lookAgain(s, w).catch((err) => console.error("[zeqqat] studio: looking at a job failed:", err));
}

export function startStudio(): void {
  let busy = false;
  setInterval(() => {
    if (busy) return;
    busy = true;
    void finishOpenWork()
      .catch((err) => console.error("[zeqqat] studio: finishing work failed:", err))
      .finally(() => (busy = false));
  }, 30_000).unref();
}

// ---------- what the agent reads ----------

async function said(caller: StudioCaller, w: Work): Promise<StudioResult> {
  const left = dollars((await balanceOf(caller.organizationId)).available);
  if (w.status === "failed") return no(`${w.error} Nothing was charged. ${left} left on the balance.`, "refused");
  const base = { id: w.id, kind: w.kind, what: w.title };
  if (w.status !== "done") {
    return {
      ok: true,
      data: { ...base, status: "working", setAside: dollars(w.hold) },
      notes: [`Being made, not finished. Ask getWork with id ${w.id} every ${w.kind === "video" ? "20" : "5"} seconds. Don't start it again: that makes and charges a second one.`],
    };
  }
  const until = w.linksUntil ? `until ${w.linksUntil.toISOString().slice(0, 16).replace("T", " ")} UTC` : "for up to a day";
  return {
    ok: true,
    data: { ...base, status: "done", links: w.links, ...(w.linksUntil ? { linksUntil: w.linksUntil.toISOString() } : {}), charged: dollars(w.charged ?? 0), left },
    notes: [`The link opens ${until}, for anyone who has it. Give it to the person, or save the file, before then.`, `It cost ${dollars(w.charged ?? 0)}, and ${left} is left on the balance.`],
  };
}

async function balance(caller: StudioCaller, s: PaidSettings): Promise<StudioResult> {
  const b = await balanceOf(caller.organizationId);
  return {
    ok: true,
    data: { left: dollars(b.available), setAside: dollars(b.held), prices: prices(s), addMoney: balancePage(caller) },
    notes: ["Only the person adds money, on their Balance page. Work that fails costs nothing."],
  };
}

// What each thing costs at most, for the Balance page and the agent.
export function prices(s: PaidSettings): { what: string; price: string }[] {
  const at = (o: Parameters<typeof planFor>[1], times = 1) => dollars(priceOf(planFor(s.provider, o).most * times, s.provider, s.margin));
  const video = (quality: "standard" | "best") => at({ kind: "video", prompt: "", quality, seconds: 8, shape: "16:9" });
  return [
    { what: "8-second video, standard", price: `up to ${video("standard")}` },
    { what: "8-second video, best", price: `up to ${video("best")}` },
    { what: "Image", price: `up to ${at({ kind: "image", prompt: "", images: [] })}` },
    { what: "Voiceover, 1,000 characters", price: `up to ${at({ kind: "voice", text: "x".repeat(1000), voice: "warm_woman" })}` },
  ];
}

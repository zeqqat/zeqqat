// The only code that changes a balance (lib/paid/settings.ts).
//
// - Money for a piece of work is set aside before it is asked for, in one
//   statement that only succeeds while there is enough. Calls at the same
//   moment queue up on that row, so together they can't spend more than it has.
// - Work ends once: paid (what it cost plus the margin, never more than was
//   set aside) or given back whole. A second ending finds nothing to do.
// - Every change to what an account owns is an entry that is never edited.
//   Added up, entries are always available + held.

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db";
import { paidBalance, paidEntry, paidTopup, paidWork } from "../../db/schema";
import { newId } from "../id";
import { dollars } from "./settings";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Work = typeof paidWork.$inferSelect;
export type Topup = typeof paidTopup.$inferSelect;

const OPEN = ["starting", "working"];

export async function balanceOf(organizationId: string): Promise<{ available: number; held: number }> {
  const [row] = await db.select({ available: paidBalance.available, held: paidBalance.held }).from(paidBalance).where(eq(paidBalance.organizationId, organizationId));
  return row ?? { available: 0, held: 0 };
}

// Sets `hold` aside and writes the work down, together. Null: not enough.
export async function setAside(work: Pick<Work, "organizationId" | "workspaceId" | "instanceId" | "userId" | "kind" | "title" | "provider" | "model" | "hold">): Promise<Work | null> {
  if (!Number.isSafeInteger(work.hold) || work.hold <= 0) throw new Error("a hold is a whole number above zero");
  return db.transaction(async (tx) => {
    const taken = await tx
      .update(paidBalance)
      .set({ available: sql`${paidBalance.available} - ${work.hold}`, held: sql`${paidBalance.held} + ${work.hold}`, updatedAt: new Date() })
      .where(and(eq(paidBalance.organizationId, work.organizationId), sql`${paidBalance.available} >= ${work.hold}`))
      .returning({ id: paidBalance.organizationId });
    if (!taken.length) return null;
    const [row] = await tx.insert(paidWork).values({ ...work, id: newId(), status: "starting" }).returning();
    return row;
  });
}

// The provider took the job: from now on it is asked how the job is doing.
export async function started(id: string, jobId: string, nextCheckAt: Date): Promise<Work | null> {
  const [row] = await db.update(paidWork).set({ status: "working", jobId, nextCheckAt }).where(and(eq(paidWork.id, id), eq(paidWork.status, "starting"))).returning();
  return row ?? null;
}

type Ending =
  | { status: "done"; charge: number; cost: number | null; links: NonNullable<Work["links"]>; linksUntil: Date | null }
  | { status: "failed"; error: string };

// Ends the work and settles the money. Returns the work as it now is: when
// someone else ended it a moment earlier, their ending.
export async function finish(id: string, end: Ending): Promise<Work> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx.select().from(paidWork).where(eq(paidWork.id, id)).for("update");
    if (!row) throw new Error("no such work");
    if (!OPEN.includes(row.status)) return row;
    const charged = end.status === "done" ? Math.max(0, Math.min(row.hold, Math.round(end.charge))) : 0;
    const [ended] = await tx
      .update(paidWork)
      .set({ charged, finishedAt: now, ...(end.status === "done" ? { status: end.status, cost: end.cost, links: end.links, linksUntil: end.linksUntil } : { status: end.status, error: end.error.slice(0, 500) }) })
      .where(eq(paidWork.id, id))
      .returning();
    await tx
      .update(paidBalance)
      .set({ available: sql`${paidBalance.available} + ${row.hold - charged}`, held: sql`${paidBalance.held} - ${row.hold}`, updatedAt: now })
      .where(eq(paidBalance.organizationId, row.organizationId));
    if (charged) await enter(tx, { organizationId: row.organizationId, kind: "work", forId: id, amount: -charged });
    return ended;
  });
}

async function enter(tx: Tx, e: { organizationId: string; kind: "topup" | "reversal" | "work"; forId: string; amount: number }) {
  await tx.insert(paidEntry).values({ id: newId(), ...e });
}

// A payment came through, or was given back afterwards. Each happens once,
// however often Paystack says so.
export async function topupPaid(reference: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [t] = await tx.update(paidTopup).set({ status: "paid", paidAt: new Date() }).where(and(eq(paidTopup.reference, reference), eq(paidTopup.status, "started"))).returning();
    if (!t) return false;
    await tx
      .insert(paidBalance)
      .values({ organizationId: t.organizationId, available: t.credit })
      .onConflictDoUpdate({ target: paidBalance.organizationId, set: { available: sql`${paidBalance.available} + ${t.credit}`, updatedAt: new Date() } });
    await enter(tx, { organizationId: t.organizationId, kind: "topup", forId: t.id, amount: t.credit });
    return true;
  });
}

// The money may be spent already: then the balance goes below zero, and
// nothing more is made until it is made good.
export async function topupReversed(reference: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [t] = await tx.update(paidTopup).set({ status: "reversed" }).where(and(eq(paidTopup.reference, reference), eq(paidTopup.status, "paid"))).returning();
    if (!t) return false;
    await tx.update(paidBalance).set({ available: sql`${paidBalance.available} - ${t.credit}`, updatedAt: new Date() }).where(eq(paidBalance.organizationId, t.organizationId));
    await enter(tx, { organizationId: t.organizationId, kind: "reversal", forId: t.id, amount: -t.credit });
    return true;
  });
}

// For the Balance page: payments and work, newest first.
export async function history(organizationId: string, limit = 30) {
  const [topups, work] = await Promise.all([
    db.select().from(paidTopup).where(and(eq(paidTopup.organizationId, organizationId), inArray(paidTopup.status, ["paid", "reversed"]))).orderBy(desc(paidTopup.createdAt)).limit(limit),
    db.select().from(paidWork).where(eq(paidWork.organizationId, organizationId)).orderBy(desc(paidWork.createdAt)).limit(limit),
  ]);
  return [
    ...topups.map((t) => ({ id: t.id, at: t.paidAt ?? t.createdAt, what: t.status === "reversed" ? "Payment, given back" : "Payment", amount: t.status === "reversed" ? 0 : t.credit, note: null as string | null })),
    ...work.map((w) => ({
      id: w.id,
      at: w.createdAt,
      what: w.title,
      amount: -(w.charged ?? 0),
      note: w.status === "failed" ? "Not made, nothing charged" : OPEN.includes(w.status) ? `Being made, up to ${dollars(w.hold)} set aside` : null,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

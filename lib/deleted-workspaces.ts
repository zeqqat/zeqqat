import { and, desc, eq, gt, inArray, isNotNull, lte, notExists, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "../db";
import { agentRequest, callLog, connection, deletedWorkspace, loopLap, organization, user, workspace } from "../db/schema";
import type { Person } from "./activity";

// Deleting a workspace ends everything it could do at once, and keeps its
// activity for 90 days (Gaita, 2027-01-01). The workspace row goes, and by
// cascade its MCP URLs, sign-ins and people, so no query can reach it by
// mistake; a deleted_workspace row keeps its name and who deleted it when.
// call_log and loop_lap keep its id without a foreign key, which is how the
// account's owners still see what it did, in Activity of the workspaces that
// are left. After 90 days the activity and the row are removed.

export const KEEP_DAYS = 90;
const DAY = 86_400_000;
const BATCH = 1000;

export const keptUntil = (deletedAt: Date) => new Date(deletedAt.getTime() + KEEP_DAYS * DAY);

// Not a server action on purpose: only for code that has already checked the
// caller owns the account (lib/actions/workspace.ts).
export async function deleteWorkspace(workspaceId: string, byUserId: string) {
  await db.transaction(async (tx) => {
    // Locked, so pressing Delete twice writes one row.
    const [ws] = await tx.select().from(workspace).where(eq(workspace.id, workspaceId)).for("update");
    if (!ws) return;
    const urls = await tx.select({ id: connection.id, name: connection.name, shortId: connection.shortId }).from(connection).where(eq(connection.workspaceId, ws.id));
    await tx.insert(deletedWorkspace).values({ id: ws.id, organizationId: ws.organizationId, name: ws.name, urls, deletedByUserId: byUserId });
    await tx.delete(workspace).where(eq(workspace.id, ws.id));
  });
}

export type DeletedWorkspace = { id: string; name: string; at: string; until: string; person: Person };

// An account's workspaces deleted in the last 90 days, latest first. Only for
// its owners: everyone else's access went with the workspace.
export const deletedWorkspaces = cache(async function deletedWorkspaces(organizationId: string): Promise<(DeletedWorkspace & { byUserId: string | null })[]> {
  const rows = await db
    .select({ d: deletedWorkspace, name: user.name, image: user.image, username: organization.slug })
    .from(deletedWorkspace)
    .leftJoin(user, eq(user.id, deletedWorkspace.deletedByUserId))
    .leftJoin(organization, and(eq(organization.ownerUserId, deletedWorkspace.deletedByUserId), eq(organization.kind, "personal")))
    .where(and(eq(deletedWorkspace.organizationId, organizationId), gt(deletedWorkspace.deletedAt, new Date(Date.now() - KEEP_DAYS * DAY))))
    .orderBy(desc(deletedWorkspace.deletedAt));
  return rows.map(({ d, name, image, username }) => ({
    id: d.id,
    name: d.name,
    at: d.deletedAt.toISOString(),
    until: keptUntil(d.deletedAt).toISOString(),
    person: name === null ? null : { name, username, image },
    byUserId: d.deletedByUserId,
  }));
});

// Removes what these workspaces did for good: their calls, the requests
// nothing else belongs to, and their mark on loop laps (a lap is part of its
// loop, which stays in the account). In batches, since a call's answer can be
// large. Safe to run again after stopping halfway.
export async function forgetActivity(workspaceIds: string[]) {
  if (!workspaceIds.length) return;
  for (;;) {
    const n = await db.transaction(async (tx) => {
      const batch = tx.select({ id: callLog.id }).from(callLog).where(inArray(callLog.workspaceId, workspaceIds)).limit(BATCH);
      const gone = await tx.delete(callLog).where(inArray(callLog.id, batch)).returning({ requestId: callLog.requestId });
      const requests = [...new Set(gone.map((g) => g.requestId).filter((r): r is string => !!r))];
      if (requests.length) {
        const used = tx.select({ one: sql`1` }).from(callLog).where(and(isNotNull(callLog.requestId), eq(callLog.requestId, agentRequest.id)));
        await tx.delete(agentRequest).where(and(inArray(agentRequest.id, requests), notExists(used)));
      }
      return gone.length;
    });
    if (n < BATCH) break;
  }
  await db.update(loopLap).set({ workspaceId: null }).where(inArray(loopLap.workspaceId, workspaceIds));
}

// Everything of the workspaces deleted 90 days ago or longer.
export async function forgetOldWorkspaces() {
  const old = await db.select({ id: deletedWorkspace.id }).from(deletedWorkspace).where(lte(deletedWorkspace.deletedAt, new Date(Date.now() - KEEP_DAYS * DAY)));
  for (const { id } of old) {
    await forgetActivity([id]);
    await db.delete(deletedWorkspace).where(eq(deletedWorkspace.id, id));
  }
}

// On start and once a day, like the other clean-ups (instrumentation.ts).
export function startDeletedWorkspaceCleanup() {
  const clean = () => void forgetOldWorkspaces().catch((err) => console.error("[zeqqat] removing old workspaces' activity failed:", err));
  clean();
  setInterval(clean, DAY).unref();
}

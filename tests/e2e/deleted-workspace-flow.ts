// What deleting a workspace keeps, and what goes 90 days later, against a real
// Postgres: lib/deleted-workspaces.ts. Run by deleted-workspace.spec.ts, or
//   pnpm exec tsx tests/e2e/deleted-workspace-flow.ts

import { assert, openFlow, runFlow } from "./flow-setup";

async function main() {
  const flow = await openFlow({ port: 54361, slug: "dokploy", url: "https://dokploy.invalid", key: "k", alias: "main" });
  try {
    const { db, s } = flow;
    const { organizationId: orgId, workspaceId: home } = flow.ctx;
    const userId = flow.ctx.userId!;
    const { eq, sql } = await import("drizzle-orm");
    const { newId } = await import("../../lib/id");
    const { createLoop } = await import("../../lib/loops/store");
    const { parseDefinition } = await import("../../lib/loops/definition");
    const { deleteWorkspace, deletedWorkspaces, forgetOldWorkspaces } = await import("../../lib/deleted-workspaces");
    const { getCall, listRequests, visibleWorkspaceIds } = await import("../../lib/activity");
    const { recentLaps } = await import("../../lib/loops/pages");
    const { listUserWorkspaces } = await import("../../lib/workspace");

    const gone = newId();
    await db.insert(s.workspace).values({ id: gone, organizationId: orgId, slug: "marketing", name: "Marketing" });
    const url = newId();
    await db.insert(s.connection).values({ id: url, organizationId: orgId, workspaceId: gone, name: "campaigns", shortId: "mk01" });
    const def = parseDefinition({ trigger: { type: "manual" }, steps: [{ id: "a", title: "A", type: "ai", instructions: "A." }], kpi: { name: "Made", aim: "up" } }, "growth");
    if (!def.ok) throw new Error(def.errors.join("\n"));
    const loop = await createLoop({ organizationId: orgId, workspaceId: gone, userId, name: "Weekly post", description: "", kind: "growth", definition: def.def, whatChanged: "First version." });
    const lap = newId();
    await db.insert(s.loopLap).values({ id: lap, loopId: loop.id, number: 1, version: 1, workspaceId: gone, connectionId: url, userId, status: "done" });

    // One request only it made, with more calls than one batch of the
    // clean-up, and one that went through both workspaces.
    const only = newId();
    const both = newId();
    await db.insert(s.agentRequest).values([{ id: only, userId, reason: "Count visitors" }, { id: both, userId, reason: "Plan the week" }]);
    const call = (workspaceId: string, requestId: string) => ({ id: newId(), organizationId: orgId, workspaceId, userId, connectionId: workspaceId === gone ? url : null, requestId, toolName: "@ann/demo.http.run", outcome: "ok", durationMs: 1, responseBody: { n: 1 } });
    await db.insert(s.callLog).values(Array.from({ length: 1500 }, () => call(gone, only)));
    const shared = call(gone, both);
    await db.insert(s.callLog).values([shared, call(home, both)]);
    const calls = async (ws: string) => Number((await db.select({ n: sql<number>`count(*)` }).from(s.callLog).where(eq(s.callLog.workspaceId, ws)))[0].n);

    await deleteWorkspace(gone, userId);
    await deleteWorkspace(gone, userId);
    assert((await db.select().from(s.connection).where(eq(s.connection.id, url))).length === 0, "its MCP URL is gone at once");
    assert((await calls(gone)) === 1501, "every call is still there");

    const all = await listUserWorkspaces(userId);
    assert(all.every((w) => w.workspaceId !== gone), "nobody can open it");
    const owner = { userId, ws: all.find((w) => w.workspaceId === home)! };
    assert((await listRequests(owner)).some((c) => c.id === only), "its owner sees what it did");
    const seen = await getCall(owner, shared.id);
    assert(seen?.call.workspaceName === "Marketing (deleted)" && seen.call.connectionName === "campaigns" && seen.call.connectionUrl === null, "a call says where it ran", seen?.call);
    assert((await recentLaps(await visibleWorkspaceIds(owner), { limit: 5 })).some((l) => l.id === lap), "its laps are there too");
    const member = { userId: newId(), ws: { ...owner.ws, orgRole: "member" as const } };
    assert(!(await visibleWorkspaceIds(member)).includes(gone), "a member doesn't see it");

    const aged = (days: number) => db.update(s.deletedWorkspace).set({ deletedAt: new Date(Date.now() - days * 86_400_000) }).where(eq(s.deletedWorkspace.id, gone));
    await aged(89.9);
    await forgetOldWorkspaces();
    assert((await calls(gone)) === 1501 && (await deletedWorkspaces(orgId)).length === 1, "on day 89 nothing is removed");

    await aged(90.1);
    assert((await deletedWorkspaces(orgId)).length === 0, "after 90 days it no longer shows");
    await forgetOldWorkspaces();
    assert((await calls(gone)) === 0, "and its calls are removed");
    assert((await db.select().from(s.deletedWorkspace)).length === 0, "with what was left of it");
    assert((await calls(home)) === 1, "the other workspace keeps its own");
    const left = (await db.select({ id: s.agentRequest.id }).from(s.agentRequest)).map((r) => r.id);
    assert(left.includes(both) && !left.includes(only), "a request goes when no other workspace was part of it", left);
    const [kept] = await db.select({ ws: s.loopLap.workspaceId }).from(s.loopLap).where(eq(s.loopLap.id, lap));
    assert(kept && kept.ws === null, "the lap stays with its loop");
  } finally {
    await flow.close();
  }
}

runFlow("deleted-workspace", main);

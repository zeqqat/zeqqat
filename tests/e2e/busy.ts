// An account with a lot in it, for tests/e2e/loops-everywhere.spec.ts:
// eight workspaces, two apps, loops in several of them, and today's calls
// and laps. Run by server.ts before the app starts.

const WORKSPACES = ["Growth", "Support", "Platform", "Documentation team", "Research", "Sales", "Billing", "Design"];

export async function seedBusy(userId: string) {
  const { db } = await import("../../db");
  const s = await import("../../db/schema");
  const { newId } = await import("../../lib/id");
  const { createLoop } = await import("../../lib/loops/store");
  const { parseDefinition } = await import("../../lib/loops/definition");
  const { importSpec } = await import("../../lib/catalog-import");
  const { mcpToolsToOpenApi } = await import("../../lib/mcp-proxy");
  const { eq } = await import("drizzle-orm");

  const [org] = await db.update(s.organization).set({ setupCompletedAt: new Date() }).where(eq(s.organization.ownerUserId, userId)).returning({ id: s.organization.id, slug: s.organization.slug });
  const ws: string[] = [];
  for (const [i, name] of WORKSPACES.entries()) {
    const id = newId();
    await db.insert(s.workspace).values({ id, organizationId: org.id, slug: name.toLowerCase().replace(/ /g, "_"), name, setupCompletedAt: new Date(), createdAt: new Date(Date.UTC(2026, 0, i + 1)) });
    ws.push(id);
  }

  // Two apps: one every workspace uses, one only the first two do.
  const app = async (slug: string, name: string, tool: string, used: string[]) => {
    const spec = JSON.stringify(mcpToolsToOpenApi([{ name: tool, description: `${name}.`, inputSchema: { type: "object", properties: { title: { type: "string" } } } }], { title: name, version: "1", mcpPath: "/mcp" }));
    const { integrationId } = await db.transaction((tx) =>
      importSpec(tx, { organizationId: org.id, orgSlug: org.slug, integrationSlug: slug, integrationName: name, official: false, rawSpec: spec, sourceUrl: `https://${slug}.example/mcp`, release: "1", kinds: { [tool]: "edit" }, nameFrom: "operationId" }),
    );
    const id = newId();
    await db.insert(s.instance).values({ id, organizationId: org.id, integrationId, alias: "main", baseUrl: `https://${slug}.example`, credential: { ciphertext: "", iv: "", tag: "" }, lastStatus: "ok" });
    await db.insert(s.workspaceInstance).values(used.map((workspaceId) => ({ workspaceId, instanceId: id })));
    const [ep] = await db.select({ id: s.apiEndpoint.id }).from(s.apiEndpoint).where(eq(s.apiEndpoint.integrationId, integrationId));
    return { instanceId: id, apiEndpointId: ep.id, toolName: `@${org.slug}/${slug}.http.${tool}` };
  };
  const mail = await app("mail", "Demo Mail", "archive", ws);
  await app("tickets", "Demo Tickets", "close", ws.slice(0, 2));

  // An agent connected to the first workspace, so its overview isn't setup.
  const connectionId = newId();
  await db.insert(s.connection).values({ id: connectionId, organizationId: org.id, workspaceId: ws[0], name: "default", shortId: "busy" });
  const oauthClientId = newId();
  await db.insert(s.oauthClient).values({ id: oauthClientId, clientId: "https://claude.ai/oauth/busy-test", clientName: "Claude", redirectUris: ["https://claude.ai/cb"] });
  const grantId = newId();
  await db.insert(s.oauthGrant).values({ id: grantId, oauthClientId, userId, organizationId: org.id, workspaceId: ws[0], connectionId, scope: "mcp" });
  await db.insert(s.oauthToken).values({ id: newId(), grantId, kind: "refresh", tokenHash: "busy-test", expiresAt: new Date(Date.now() + 86_400_000) });

  const loops = [
    { name: "Inbox under control", at: 0, kind: "growth", description: "Archives newsletters nobody opens and drafts answers to the mail that needs one.", visibility: "public", laps: 2 },
    { name: "Close stale tickets that nobody has answered in two weeks", at: 1, kind: "goal", description: "Finds tickets waiting on the customer, asks once more, then closes them.", visibility: "private", laps: 1 },
    { name: "Error rate guard", at: 2, kind: "guard", description: "Looks at the error rate after each deploy and rolls back when it jumps.", visibility: "private", laps: 0 },
  ] as const;
  const now = Date.now();
  for (const l of loops) {
    const parsed = parseDefinition(
      {
        trigger: { type: "interval", every: "Every day 9:00" },
        steps: [{ id: "work", title: "Do the work", type: "ai", instructions: "Do it." }],
        kpi: { name: "Things left", aim: l.kind === "growth" ? "up" : "down", ...(l.kind === "goal" ? { target: 0 } : l.kind === "guard" ? { max: 5 } : {}) },
        apps: l.at === 0 ? ["mail"] : ["tickets"],
      },
      l.kind,
    );
    if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
    const row = await createLoop({ organizationId: org.id, workspaceId: ws[l.at], userId, name: l.name, description: l.description, kind: l.kind, visibility: l.visibility, definition: parsed.def, whatChanged: "First version." });
    for (let n = 1; n <= l.laps; n++) {
      const at = new Date(now - (l.laps - n) * 60_000 - l.at * 30_000);
      await db.insert(s.loopLap).values({
        id: newId(), loopId: row.id, number: n, version: 1, workspaceId: ws[l.at], connectionId, oauthClientId, userId, agent: n === 2 ? "chatgpt.com" : "claude.ai", status: "done", kpiValue: String(10 + n), startedAt: at, finishedAt: at,
        summary: `Lap ${n} went through 42 messages. ${"It archived the newsletters nobody opened this month and wrote drafts for the rest, which wait for a person to send them. ".repeat(4)}`,
      });
    }
    await db.update(s.loop).set({ lapCount: l.laps }).where(eq(s.loop.id, row.id));
  }

  // A workspace moved into an organization takes its loops along, here one
  // whose slug the organization already has.
  const team = newId();
  await db.insert(s.organization).values({ id: team, slug: "busy_team", displayName: "Busy Team", kind: "organization", ownerUserId: userId });
  await db.insert(s.membership).values({ id: newId(), userId, organizationId: team, role: "owner" });
  const moving = newId();
  await db.insert(s.workspace).values({ id: moving, organizationId: org.id, slug: "moving", name: "Moving" });
  const def = parseDefinition({ trigger: { type: "manual" }, steps: [{ id: "a", title: "A", type: "ai", instructions: "A." }], kpi: { name: "Moved", aim: "up" } }, "growth");
  if (!def.ok) throw new Error(def.errors.join("\n"));
  const plain = { userId, name: "Moving loop", description: "", kind: "growth" as const, definition: def.def, whatChanged: "First version." };
  await createLoop({ ...plain, organizationId: team, workspaceId: null });
  await createLoop({ ...plain, organizationId: org.id, workspaceId: moving });
  const { transferWorkspace } = await import("../../lib/transfer");
  await transferWorkspace({ workspaceId: moving, toOrganizationId: team, userId });

  // Today's calls: most fine, one blocked, one with a secret taken out.
  for (const [i, c] of [{ outcome: "ok" }, { outcome: "ok" }, { outcome: "ok" }, { outcome: "ok", responseBody: { key: "[redacted by zeqqat]" } }, { outcome: "blocked", errorMessage: "Not allowed." }].entries()) {
    const at = new Date(now - 90_000 - i * 1000);
    const requestId = newId();
    await db.insert(s.agentRequest).values({ id: requestId, userId, oauthClientId, reason: `Tidy the inbox, part ${i + 1}`, startedAt: at, lastCallAt: at });
    await db.insert(s.callLog).values({ id: newId(), organizationId: org.id, workspaceId: ws[0], oauthClientId, userId, connectionId, ...mail, instanceAlias: "main", requestId, reason: "Tidy the inbox", durationMs: 80, requestArgs: { title: "x" }, createdAt: at, ...c });
  }
}

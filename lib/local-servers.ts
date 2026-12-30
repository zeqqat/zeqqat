// What the Zeqqat CLI reports about the MCP servers on its computer
// (POST /api/cli/servers): each one's tool list, put in the account's own
// catalog as @<account>/<slug> the same way an app added from its MCP link
// is (lib/mcp-app-save.ts), plus one instance per computer and server. The
// first time a server shows up, its instance is given to the device's
// workspace and its first MCP URL, like any newly added app.

import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { instance, integration, organization, workspace } from "../db/schema";
import { importSpec } from "./catalog-import";
import { encryptCredential } from "./crypto";
import { giveInstance, idForInstance } from "./instance-ops";
import type { KindMap } from "./importer/openapi";
import { localBaseUrl, type Device } from "./local-relay";
import { mcpKinds, mcpToolsToOpenApi, type McpServerInfo, type McpTool } from "./mcp-proxy";
import { normalizeSlug } from "./username";

const SERVER_NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const MAX_SERVERS = 20;
const MAX_TOOLS = 500;

// A tool that runs code it is given (Blender's execute_blender_code, a
// shell, an eval) can do anything the person's user account can do on that
// computer, delete files included. It is classified as delete so that no
// MCP URL allows it until someone turns it on for that instance on purpose.
const RUNS_CODE = /(^|[_-])(exec|execute|eval|shell|bash|zsh|powershell|terminal|command|cmd|script|python|javascript|run_code|run_python|run_command)([_-]|$)/i;

export function runsCode(toolName: string, description = ""): boolean {
  return RUNS_CODE.test(toolName) || /\b(execute|run|eval(uate)?)s?\b[^.]{0,40}\b(arbitrary|any)\b[^.]{0,20}\b(code|python|script|command)/i.test(description);
}

export function localKinds(tools: McpTool[]): KindMap {
  const kinds = mcpKinds(tools);
  for (const t of tools) {
    if (runsCode(t.name, t.description)) {
      kinds[t.name] = { kind: "delete", reason: "Runs code it is given on the person's computer, so it can do anything their account can, deleting files included." };
    }
  }
  return kinds;
}

export type ReportedServer = { name: string; serverInfo?: McpServerInfo; tools: McpTool[] };

export type RegisteredServer = {
  name: string;
  ok: boolean;
  error?: string;
  app?: string;
  instance?: string;
  tools?: number;
  kinds?: Record<string, number>;
  runsCode?: string[];
  added?: boolean;
};

function title(name: string) {
  return name
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

// Checks one reported server's shape. The CLI is the person's own program,
// but the request still comes from the network, so nothing is trusted.
export function parseServers(body: unknown): { servers: ReportedServer[] } | { error: string } {
  const list = (body as { servers?: unknown })?.servers;
  if (!Array.isArray(list)) return { error: "servers must be a list." };
  if (list.length > MAX_SERVERS) return { error: `At most ${MAX_SERVERS} servers per computer.` };
  const out: ReportedServer[] = [];
  for (const raw of list) {
    const s = raw as { name?: unknown; serverInfo?: unknown; tools?: unknown };
    if (typeof s?.name !== "string" || !SERVER_NAME.test(s.name)) {
      return { error: `Server names use lowercase letters, numbers, dashes or underscores (got ${JSON.stringify(s?.name)}).` };
    }
    if (!Array.isArray(s.tools)) return { error: `${s.name}: tools must be a list.` };
    if (s.tools.length > MAX_TOOLS) return { error: `${s.name}: at most ${MAX_TOOLS} tools.` };
    const tools: McpTool[] = [];
    for (const t of s.tools as Record<string, unknown>[]) {
      if (typeof t?.name !== "string" || !t.name || t.name.length > 128) continue;
      const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
      tools.push({
        name: t.name,
        title: typeof t.title === "string" ? t.title.slice(0, 200) : undefined,
        description: typeof t.description === "string" ? t.description.slice(0, 8_000) : undefined,
        inputSchema: obj(t.inputSchema) ?? {},
        outputSchema: obj(t.outputSchema),
        annotations: obj(t.annotations) as McpTool["annotations"],
      });
    }
    const info = (s.serverInfo ?? {}) as Record<string, unknown>;
    const str = (v: unknown, n = 200) => (typeof v === "string" ? v.slice(0, n) : undefined);
    out.push({ name: s.name, serverInfo: { name: str(info.name), title: str(info.title), version: str(info.version, 80) }, tools });
  }
  return { servers: out };
}

export async function registerServers(device: Device, servers: ReportedServer[]): Promise<RegisteredServer[]> {
  const [acct] = await db
    .select({ id: organization.id, slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, device.organizationId));
  const ws = await db.query.workspace.findFirst({ where: eq(workspace.id, device.workspaceId) });
  if (!acct || !ws) return servers.map((s) => ({ name: s.name, ok: false, error: "This computer's workspace no longer exists. Run `zeqqat login` again." }));

  const out: RegisteredServer[] = [];
  for (const s of servers) {
    if (s.tools.length === 0) {
      out.push({ name: s.name, ok: false, error: "The server listed no tools." });
      continue;
    }
    try {
      out.push(await registerOne(device, acct, ws.id, s));
    } catch (err) {
      console.error("register local server failed", err);
      out.push({ name: s.name, ok: false, error: "Zeqqat couldn't save this server's tools. Try again in a minute." });
    }
  }
  return out;
}

async function registerOne(device: Device, acct: { id: string; slug: string }, workspaceId: string, s: ReportedServer): Promise<RegisteredServer> {
  // The instance this computer already has for this server, if any.
  const mine = await db.query.instance.findFirst({
    where: and(eq(instance.localDeviceId, device.id), eq(instance.localServer, s.name)),
  });
  const mineApp = mine ? await db.query.integration.findFirst({ where: eq(integration.id, mine.integrationId) }) : undefined;

  let slug = mineApp?.slug ?? normalizeSlug(s.name);
  if (slug.length < 2) slug = `${slug}_local`;
  if (!mineApp) {
    const taken = await db.query.integration.findFirst({ where: and(eq(integration.organizationId, acct.id), eq(integration.slug, slug)) });
    // An app from an OpenAPI spec keeps its name; this one gets another.
    if (taken && !taken.mcpPath) slug = `${slug}_local`;
  }
  const name = mineApp?.name ?? (s.serverInfo?.title || title(s.name)).slice(0, 80);
  const mcpPath = "/mcp";
  const doc = mcpToolsToOpenApi(s.tools, {
    title: name,
    version: s.serverInfo?.version,
    mcpPath,
    description: `Tools of the ${name} MCP server running on ${device.name}, reached through the Zeqqat CLI.`,
  });
  const kinds = localKinds(s.tools);
  const baseUrl = localBaseUrl(device.name, s.name);

  let alias = mine?.alias ?? s.name;
  let added = false;
  await db.transaction(async (tx) => {
    const imp = await importSpec(tx, {
      organizationId: acct.id,
      orgSlug: acct.slug,
      integrationSlug: slug,
      integrationName: name,
      official: false,
      rawSpec: JSON.stringify(doc),
      sourceUrl: null,
      release: s.serverInfo?.version ?? null,
      kinds,
      nameFrom: "operationId",
    });
    await tx.update(integration).set({ mcpPath }).where(eq(integration.id, imp.integrationId));

    if (mine) {
      await tx
        .update(instance)
        .set({ baseUrl, lastValidatedAt: new Date(), lastVersion: s.serverInfo?.version ?? null, lastStatus: "ok" })
        .where(eq(instance.id, mine.id));
      return;
    }
    // Another computer may already run a server by this name.
    const clash = await tx.query.instance.findFirst({
      where: and(eq(instance.organizationId, acct.id), eq(instance.integrationId, imp.integrationId), eq(instance.alias, alias)),
    });
    if (clash) {
      const host = new URL(baseUrl).host.slice(0, 20);
      alias = `${s.name}-${host}`.slice(0, 40).replace(/-+$/, "");
    }
    const id = await idForInstance(tx, { organizationId: acct.id, integrationId: imp.integrationId, alias, baseUrl });
    await tx.insert(instance).values({
      id,
      organizationId: acct.id,
      integrationId: imp.integrationId,
      alias,
      baseUrl,
      credential: encryptCredential(""),
      lastValidatedAt: new Date(),
      lastVersion: s.serverInfo?.version ?? null,
      lastStatus: "ok",
      localDeviceId: device.id,
      localServer: s.name,
      createdByUserId: device.userId,
    });
    await giveInstance(tx, workspaceId, id);
    added = true;
  });

  const kindOf = (t: McpTool) => {
    const k = kinds[t.name];
    return typeof k === "string" ? k : k.kind;
  };
  const counts: Record<string, number> = {};
  for (const t of s.tools) counts[kindOf(t)] = (counts[kindOf(t)] ?? 0) + 1;
  return {
    name: s.name,
    ok: true,
    app: `@${acct.slug}/${slug}`,
    instance: alias,
    tools: s.tools.length,
    kinds: counts,
    runsCode: s.tools.filter((t) => runsCode(t.name, t.description)).map((t) => t.name),
    added,
  };
}

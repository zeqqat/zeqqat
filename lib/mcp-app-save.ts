import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "../db";
import { instance, integration, organization } from "../db/schema";
import { MCP_PRESETS } from "./app-presets";
import { integrationRef } from "./catalog";
import type { CatalogOwner } from "./catalog-owner";
import type { PlaceWorkspace } from "./connect-place";
import { importSpec, type Tx } from "./catalog-import";
import { primaryConnection } from "./connections";
import { encryptCredential } from "./crypto";
import { noteAccount, takenBy } from "./instance-account";
import { takenText } from "./same-account";
import { giveInstance, idForInstance } from "./instance-ops";
import { rulesFor } from "./integration-rules";
import type { KeyHint } from "./key-hint";
import { callMcpTool, listMcpTools, McpError, mcpKinds, mcpToolsToOpenApi, openMcpSession, splitMcpUrl } from "./mcp-proxy";
import { checkHost, ImportError } from "./spec-import";
import { normalizeSlug } from "./username";

// Shared by both ways of adding an app through its MCP server: pasting a
// key (lib/actions/mcp-apps.ts) and signing in with the app
// (app/api/mcp-oauth/callback).

const ALIAS = /^[a-z0-9][a-z0-9_-]{0,39}$/;

function pgCode(err: unknown) {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
}

// taken: the connection that already has this account.
type Saved = { error: string; taken?: string } | { ok: true };

export type McpTarget = {
  alias: string;
  mcpUrl: string;
  baseUrl: string;
  mcpPath: string;
  existing: typeof integration.$inferSelect | undefined;
  preset: (typeof MCP_PRESETS)[number] | undefined;
};

// Checks the form's name, link and app before anything is sent anywhere.
export async function checkMcpTarget(p: {
  // Catalogs the app may already be in (lib/catalog-owner.ts catalogOrgIds).
  catalogOrgIds: string[];
  alias: string;
  mcpUrlRaw: string;
  integrationId: string;
  presetSlug: string;
}): Promise<{ error: string } | McpTarget> {
  const existing = p.integrationId
    ? await db.query.integration.findFirst({
        where: and(eq(integration.id, p.integrationId), or(eq(integration.official, true), inArray(integration.organizationId, p.catalogOrgIds))),
      })
    : undefined;
  if (p.integrationId && (!existing || !existing.mcpPath)) return { error: "That app isn't in this account's catalog." };
  const preset = MCP_PRESETS.find((x) => x.slug === (existing?.slug ?? p.presetSlug));

  if (!p.alias || !p.mcpUrlRaw) return { error: "Fill in the name and the MCP link." };
  if (!ALIAS.test(p.alias)) {
    return { error: "Use lowercase letters, numbers, dashes or underscores for the name, for example production." };
  }
  try {
    const url = new URL(p.mcpUrlRaw);
    await checkHost(url);
    const link = splitMcpUrl(p.mcpUrlRaw, existing?.mcpPath ?? preset?.mcpPath ?? "/");
    // A bundled app's tools carry their path, so whatever was pasted after
    // the address (nothing, the MCP link, a page of the app) doesn't matter.
    const baseUrl = link.baseUrl;
    const mcpPath = existing?.official && existing.mcpPath ? existing.mcpPath : link.mcpPath;
    return { alias: p.alias, mcpUrl: `${baseUrl}${mcpPath}`, baseUrl, mcpPath, existing, preset };
  } catch (err) {
    return { error: err instanceof ImportError ? err.message : "That link isn't valid. Include https://." };
  }
}

// Lists the server's tools with the credential (which also proves the link
// and the credential work), puts them in a catalog (the account's own as
// @<account>/<slug>, or @zeqqat for the operator, lib/catalog-owner.ts;
// an app already added stays where it is), then saves the instance under
// the account. Connecting another instance
// lists the tools again, so the catalog follows the server.
export async function saveMcpApp(p: {
  userId: string;
  acct: CatalogOwner;
  // Whose catalog a new app goes into; defaults to the account's.
  catalog?: CatalogOwner;
  toWorkspace: PlaceWorkspace | null;
  target: McpTarget;
  nameRaw: string;
  // What goes in the Authorization header now; empty for none.
  authorization: string;
  // What's kept (encrypted) for later calls, and what the dashboard shows of it.
  secret: string;
  hint: KeyHint;
}): Promise<Saved> {
  const { target, acct } = p;
  const { baseUrl, mcpPath, existing, preset, alias } = target;

  const headers = new Headers({ "user-agent": "Zeqqat" });
  if (p.authorization) headers.set("authorization", p.authorization);
  let tools;
  let serverInfo;
  try {
    const session = await openMcpSession(`${baseUrl}${mcpPath}`, headers);
    serverInfo = session.serverInfo;
    tools = await listMcpTools(session);
    const refused = existing?.official ? await keyRefused(existing, `${baseUrl}${mcpPath}`, headers) : null;
    if (refused) return { error: refused };
  } catch (err) {
    if (err instanceof McpError) return { error: err.message };
    return { error: `Couldn't reach ${new URL(baseUrl).host}. Check the MCP link.` };
  }
  if (tools.length === 0) return { error: "That MCP server lists no tools for this key." };
  if (existing?.official) return saveOfficialInstance({ ...p, existing });

  const nameRaw = p.nameRaw;
  const name = (existing?.name ?? preset?.name ?? (nameRaw || serverInfo.title || serverInfo.name || new URL(baseUrl).hostname)).slice(0, 80);
  const slug = existing?.slug ?? preset?.slug ?? normalizeSlug(nameRaw || serverInfo.name || serverInfo.title || new URL(baseUrl).hostname.split(".")[0]);
  if (slug.length < 2) return { error: "Couldn't make a short name for this app. Fill in its name." };

  // An app already added stays in its catalog; a new one goes where the form said.
  let catalog = p.catalog ?? acct;
  if (existing && existing.organizationId !== catalog.organizationId) {
    const org = await db.query.organization.findFirst({ where: eq(organization.id, existing.organizationId) });
    if (!org) return { error: "That app isn't in this account's catalog." };
    catalog = { organizationId: org.id, organizationSlug: org.slug };
  }
  const sameSlug = await db.query.integration.findFirst({
    where: and(eq(integration.organizationId, catalog.organizationId), eq(integration.slug, slug)),
  });
  if (sameSlug && !sameSlug.mcpPath) {
    return { error: `@${catalog.organizationSlug} already has an app called ${slug} from an OpenAPI spec. Give this one another name.` };
  }

  const taken = sameSlug && (await alreadyThere(p, sameSlug.id));
  if (taken) return taken;

  const doc = mcpToolsToOpenApi(tools, { title: name, version: serverInfo.version, mcpPath });
  try {
    await noteAccount(await db.transaction(async (tx) => {
      const s = await importSpec(tx, {
        organizationId: catalog.organizationId,
        orgSlug: catalog.organizationSlug,
        integrationSlug: slug,
        integrationName: sameSlug?.name ?? name,
        official: false,
        rawSpec: JSON.stringify(doc),
        sourceUrl: `${baseUrl}${mcpPath}`,
        release: serverInfo.version ?? null,
        kinds: { ...mcpKinds(tools), ...MCP_PRESETS.find((x) => x.slug === slug)?.kinds },
        nameFrom: "operationId",
      });
      await tx
        .update(integration)
        .set({
          mcpPath,
          specUrl: `${baseUrl}${mcpPath}`,
          defaultBaseUrl: `${baseUrl}${mcpPath}`,
          logoUrl: sameSlug?.logoUrl ?? preset?.logo ?? null,
          docsUrl: sameSlug?.docsUrl ?? preset?.docsUrl ?? null,
        })
        .where(eq(integration.id, s.integrationId));
      return insertInstance(tx, p, { integrationId: s.integrationId, version: serverInfo.version ?? null });
    }));
    if (p.toWorkspace) await primaryConnection(p.toWorkspace, p.userId);
  } catch (err) {
    if (pgCode(err) === "23505") return { error: nameTaken(alias) };
    // Show the form again with a message, not an error page, so the person
    // knows nothing was saved.
    console.error("connect MCP app failed", err);
    return { error: `Zeqqat listed ${tools.length} tools but couldn't save them. Nothing was saved; try again in a minute.` };
  }
  return { ok: true };
}

// Runs the app's free check (keyCheck in its rules), for a server that lists
// its tools for any key. Says why the key was refused, or null when it works.
async function keyRefused(app: typeof integration.$inferSelect, url: string, headers: Headers): Promise<string | null> {
  const rules = rulesFor(integrationRef("zeqqat", app.slug));
  if (!rules?.keyCheck) return null;
  const r = await callMcpTool(url, headers, rules.keyCheck, {});
  let data: unknown = null;
  try {
    data = JSON.parse(r.text);
  } catch {
    // not JSON; only r.ok says
  }
  if (r.ok && rules.failed?.(rules.keyCheck, data) === undefined) return null;
  const d = (data ?? {}) as { error?: unknown; detail?: unknown };
  const why = [d.error, d.detail].find((v) => typeof v === "string");
  return `${app.name} refused the key${why ? `: ${String(why).slice(0, 200)}` : ""}. Check the key.`;
}

type SaveParams = Parameters<typeof saveMcpApp>[0];

async function alreadyThere(p: SaveParams, integrationId: string) {
  const secret = p.authorization.replace(/^Bearer /, "");
  const taken = await takenBy({ organizationId: p.acct.organizationId, integrationId, baseUrl: p.target.baseUrl, secret });
  return taken ? { error: takenText(taken, "saved"), taken: taken.alias } : null;
}

const nameTaken = (alias: string) => `This app already has an instance called "${alias}". Pick another name.`;

async function insertInstance(tx: Tx, p: SaveParams, i: { integrationId: string; version: string | null }) {
  const instanceId = await idForInstance(tx, { organizationId: p.acct.organizationId, integrationId: i.integrationId, alias: p.target.alias, baseUrl: p.target.baseUrl });
  await tx.insert(instance).values({
    id: instanceId,
    organizationId: p.acct.organizationId,
    integrationId: i.integrationId,
    alias: p.target.alias,
    baseUrl: p.target.baseUrl,
    credential: encryptCredential(p.secret),
    keyHint: p.hint,
    lastValidatedAt: new Date(),
    lastVersion: i.version,
    lastStatus: "ok",
    createdByUserId: p.userId,
  });
  if (p.toWorkspace) await giveInstance(tx, p.toWorkspace.workspaceId, instanceId);
  return instanceId;
}

// An app from Zeqqat's own catalog (Openship). Its tools and their kinds
// are bundled and reviewed, and every account shares them, so what one
// person's key may see never changes them: only the instance is saved.
async function saveOfficialInstance(p: SaveParams & { existing: typeof integration.$inferSelect }): Promise<Saved> {
  const { alias } = p.target;
  const taken = await alreadyThere(p, p.existing.id);
  if (taken) return taken;
  try {
    await noteAccount(await db.transaction((tx) => insertInstance(tx, p, { integrationId: p.existing.id, version: null })));
    if (p.toWorkspace) await primaryConnection(p.toWorkspace, p.userId);
  } catch (err) {
    if (pgCode(err) === "23505") return { error: nameTaken(alias) };
    console.error("connect app failed", err);
    return { error: `${p.existing.name} accepted the key, but Zeqqat couldn't save it. Nothing was saved; try again in a minute.` };
  }
  return { ok: true };
}

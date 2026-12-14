import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { instance, integration } from "../db/schema";
import { MCP_PRESETS } from "./app-presets";
import { importSpec } from "./catalog-import";
import { primaryConnection } from "./connections";
import { encryptCredential } from "./crypto";
import { accountHref, hrefIn } from "./guard";
import { newId } from "./id";
import { giveInstance } from "./instance-ops";
import type { KeyHint } from "./key-hint";
import { listMcpTools, McpError, mcpKinds, mcpToolsToOpenApi, openMcpSession, splitMcpUrl } from "./mcp-proxy";
import { checkHost, ImportError } from "./spec-import";
import { normalizeSlug } from "./username";
import type { UserWorkspace } from "./workspace";

// Shared by both ways of adding an app through its MCP server: pasting a
// key (lib/actions/mcp-apps.ts) and signing in with the app
// (app/api/mcp-oauth/callback).

const ALIAS = /^[a-z0-9][a-z0-9_-]{0,39}$/;

function pgCode(err: unknown) {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
}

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
  organizationId: string;
  alias: string;
  mcpUrlRaw: string;
  integrationId: string;
  presetSlug: string;
}): Promise<{ error: string } | McpTarget> {
  const existing = p.integrationId
    ? await db.query.integration.findFirst({
        where: and(eq(integration.id, p.integrationId), eq(integration.organizationId, p.organizationId)),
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
    const { baseUrl, mcpPath } = splitMcpUrl(p.mcpUrlRaw, existing?.mcpPath ?? preset?.mcpPath ?? "/");
    return { alias: p.alias, mcpUrl: `${baseUrl}${mcpPath}`, baseUrl, mcpPath, existing, preset };
  } catch (err) {
    return { error: err instanceof ImportError ? err.message : "That link isn't valid. Include https://." };
  }
}

// Lists the server's tools with the credential (which also proves the link
// and the credential work), puts them in the account's own catalog as
// @<account>/<slug>, then saves the instance. Connecting another instance
// lists the tools again, so the catalog follows the server.
export async function saveMcpApp(p: {
  userId: string;
  acct: { organizationId: string; organizationSlug: string };
  toWorkspace: UserWorkspace | null;
  target: McpTarget;
  nameRaw: string;
  // What goes in the Authorization header now; empty for none.
  authorization: string;
  // What's kept (encrypted) for later calls, and what the dashboard shows of it.
  secret: string;
  hint: KeyHint;
}): Promise<{ error: string } | { redirectTo: string }> {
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
  } catch (err) {
    if (err instanceof McpError) return { error: err.message };
    return { error: `Couldn't reach ${new URL(baseUrl).host}. Check the MCP link.` };
  }
  if (tools.length === 0) return { error: "That MCP server lists no tools for this key." };

  const nameRaw = p.nameRaw;
  const name = (existing?.name ?? preset?.name ?? (nameRaw || serverInfo.title || serverInfo.name || new URL(baseUrl).hostname)).slice(0, 80);
  const slug = existing?.slug ?? preset?.slug ?? normalizeSlug(nameRaw || serverInfo.name || serverInfo.title || new URL(baseUrl).hostname.split(".")[0]);
  if (slug.length < 2) return { error: "Couldn't make a short name for this app. Fill in its name." };

  const sameSlug = await db.query.integration.findFirst({
    where: and(eq(integration.organizationId, acct.organizationId), eq(integration.slug, slug)),
  });
  if (sameSlug && !sameSlug.mcpPath) {
    return { error: `This account already has an app called ${slug} from an OpenAPI spec. Give this one another name.` };
  }

  const doc = mcpToolsToOpenApi(tools, { title: name, version: serverInfo.version, mcpPath });
  const instanceId = newId();
  try {
    await db.transaction(async (tx) => {
      const s = await importSpec(tx, {
        organizationId: acct.organizationId,
        orgSlug: acct.organizationSlug,
        integrationSlug: slug,
        integrationName: sameSlug?.name ?? name,
        official: false,
        rawSpec: JSON.stringify(doc),
        sourceUrl: `${baseUrl}${mcpPath}`,
        release: serverInfo.version ?? null,
        kinds: mcpKinds(tools),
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
      await tx.insert(instance).values({
        id: instanceId,
        organizationId: acct.organizationId,
        integrationId: s.integrationId,
        alias,
        baseUrl,
        credential: encryptCredential(p.secret),
        keyHint: p.hint,
        lastValidatedAt: new Date(),
        lastVersion: serverInfo.version ?? null,
        lastStatus: "ok",
        createdByUserId: p.userId,
      });
      if (p.toWorkspace) await giveInstance(tx, p.toWorkspace.workspaceId, instanceId);
    });
    if (p.toWorkspace) await primaryConnection(p.toWorkspace, p.userId);
  } catch (err) {
    if (pgCode(err) === "23505") return { error: `This app already has an instance called "${alias}". Pick another name.` };
    // Show the form again with a message, not an error page, so the person
    // knows nothing was saved.
    console.error("connect MCP app failed", err);
    return { error: `Zeqqat listed ${tools.length} tools but couldn't save them. Nothing was saved; try again in a minute.` };
  }

  const base = p.toWorkspace ? hrefIn(p.toWorkspace) : accountHref(acct);
  return { redirectTo: `${base}/apps?connected=${encodeURIComponent(alias)}` };
}

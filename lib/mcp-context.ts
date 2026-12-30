import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { apiEndpoint, connectionGrant, instance, integration, organization, user, workspace } from "../db/schema";
import { integrationRef } from "./catalog";
import { releaseStatus } from "./changelog";
import { connectionUrl, ROLE_CAP, type CallerRole } from "./connections";
import { decryptCredential, type EncryptedCredential } from "./crypto";
import { publicUrl } from "./env";
import type { McpContext } from "./mcp-auth";
import { BUILT_IN } from "./mcp-directory";
import { decodeOAuthCredential } from "./mcp-oauth";
import { YOUTUBE_SLUG } from "./oauth-apps";
import { wsBase } from "./paths";
import { accessFor, accessSummary, type InstanceAccess } from "./policies";

import { inWorkspace } from "./instance-scope";
// The context every tool result carries (project doc
// mcp-context-and-policy-v1, section 2). Clients differ on what reaches
// the model: some pass server instructions on, some drop them; some show
// a result's `content` text, others its `structuredContent`. So the same
// object goes in instructions, in the first content block of every
// result, and in structuredContent.context. JSON keys are camelCase.

export type ContextInstance = {
  name: string;
  // Who the instance is signed in as, where a sign-in is for one thing (a
  // YouTube channel), so an AI with two never publishes to the wrong one.
  account?: string;
  // The policy attached to this instance on this connection (its canonical
  // name), or null when the connection allows tools by kind instead.
  policy?: string | null;
  // Only in the full context and the instructions (zeqqat_whoami,
  // zeqqat_policy); results carry the instance name alone.
  policySummary?: string;
};

export type ContextIntegration = {
  name: string; // @author/slug: whose tool set this is
  title: string; // "Dokploy"
  // How many tools the integration has (its catalog, not what this
  // connection may run: permissions are policySummary and allowedOn).
  toolCount: number;
  // What kinds of tools exist (each endpoint's first spec tag), so the
  // agent knows what to search for. Only in the full context
  // (zeqqat_whoami): repeated on every result, it would cost too much.
  categories?: string[];
  instances: ContextInstance[];
};

// The MCP URL the call came in on. Names aren't unique inside an account;
// the id tells same-named ones apart.
export type ContextMcpUrl = { name: string; id: string; url: string };

// The workspace the MCP URL belongs to. `dashboard` (its page) is only in
// the full context (zeqqat_whoami).
export type ContextWorkspace = { name: string; dashboard?: string; mcpUrl: ContextMcpUrl | null };

// The account that owns the MCP URL and its workspace: a person (personal)
// or an organization. Not necessarily the caller (currentUser), who may be
// working in someone else's account. "username" is the same field for
// people and organizations (project doc context-account-and-catalog-v1).
export type ContextAccount = {
  username: string;
  type: "personal" | "organization";
  // The account's page in the dashboard (/<username>). Only in the full
  // context (zeqqat_whoami).
  dashboard?: string;
  workspace: ContextWorkspace;
};

// The Zeqqat build answering, so an agent can tell which version an
// install runs and whether an update is out. Only in the full context
// (zeqqat_whoami).
export type ContextZeqqat = {
  version: string;
  latest: string;
  updateAvailable: boolean;
};

// The person the agent is acting for (null on a public MCP URL, which has
// no sign-in). Only in the full context (zeqqat_whoami).
export type ContextCaller = { name: string; username: string | null };

export type ZeqqatContext = {
  zeqqat?: ContextZeqqat;
  currentUser?: ContextCaller | null;
  currentAccount: ContextAccount;
  integrations: ContextIntegration[];
  missing?: string;
  // In the slim per-result context: which tool gives what it leaves out.
  more?: string;
  notice: string | null;
};

export type ReachableInstance = {
  id: string;
  alias: string;
  integrationId: string;
  integrationSlug: string;
  integrationTitle: string;
  integrationOrgSlug: string;
  account?: string;
  access: InstanceAccess;
};

const MISSING =
  "Only the integrations listed here are connected. If the user needs another one, tell them it is not on this MCP URL; they can add it in the Zeqqat dashboard.";

// What an AI is told while its MCP URL reaches no app: that's how everyone
// starts (Setup is only connecting the AI). `add` is the page that adds one.
export function noAppsYet(add: string): string {
  return (
    `No app is connected to this MCP URL yet, so there is nothing to run. A workspace admin adds the first one at ${add}: ` +
    `${BUILT_IN.map((a) => a.name).join(", ")}, or any app with an MCP link or an OpenAPI spec. Keys go on that page, never in the chat. ` +
    "Once they say it is added, call zeqqat_whoami again: its tools are here, with nothing to reconnect."
  );
}

// Added to `missing` in the compact context, which has no categories.
const CATEGORIES_HINT = " Call zeqqat_whoami to see each integration's tool categories.";

export type CatalogStats = { toolCount: number; categories: string[] };

// Above this many instances, the context sent with every result is cut
// down to counts; zeqqat_whoami always returns the full list.
export const FULL_CONTEXT_MAX_INSTANCES = 20;

// The instances this connection reaches, with what the caller may do on
// each (a policy, or kinds). Checked fresh on every call.
export async function reachableInstances(
  ctx: Pick<McpContext, "connectionId" | "workspaceId" | "callerRole">,
): Promise<ReachableInstance[]> {
  const rows = await db
    .select({
      id: instance.id,
      alias: instance.alias,
      credential: instance.credential,
      integrationId: integration.id,
      integrationSlug: integration.slug,
      integrationTitle: integration.name,
      integrationOrgSlug: organization.slug,
    })
    .from(connectionGrant)
    .innerJoin(instance, eq(instance.id, connectionGrant.instanceId))
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .innerJoin(organization, eq(organization.id, integration.organizationId))
    .where(and(eq(connectionGrant.connectionId, ctx.connectionId), inWorkspace(ctx.workspaceId)))
    .orderBy(asc(integration.slug), asc(instance.alias));
  return Promise.all(
    rows.map(async ({ credential, ...r }) => {
      const account = accountName(r.integrationSlug, credential);
      return { ...r, ...(account ? { account } : {}), access: await accessFor(ctx.connectionId, r.id, ctx.callerRole) };
    }),
  );
}

// Only YouTube's sign-in is for one named thing, so no other key is opened.
function accountName(slug: string, credential: EncryptedCredential): string | undefined {
  if (slug !== YOUTUBE_SLUG) return undefined;
  try {
    return decodeOAuthCredential(decryptCredential(credential))?.accountName;
  } catch {
    return undefined;
  }
}

// Tool count and categories per integration id: live endpoints only
// (removed ones can't be searched or run). A category is an endpoint's
// first spec tag, raw, because the agent searches with it.
export async function catalogStats(integrationIds: string[]): Promise<Map<string, CatalogStats>> {
  const out = new Map<string, CatalogStats>();
  if (integrationIds.length === 0) return out;
  const rows = await db
    .select({
      integrationId: apiEndpoint.integrationId,
      toolCount: sql<number>`count(*)::int`,
      categories: sql<(string | null)[]>`array_agg(distinct ${apiEndpoint.tags}->>0)`,
    })
    .from(apiEndpoint)
    .where(and(inArray(apiEndpoint.integrationId, integrationIds), isNull(apiEndpoint.removedAt)))
    .groupBy(apiEndpoint.integrationId);
  for (const r of rows) {
    out.set(r.integrationId, { toolCount: Number(r.toolCount), categories: sortedCategories(r.categories ?? []) });
  }
  return out;
}

export function sortedCategories(tags: (string | null | undefined)[]): string[] {
  return [...new Set(tags.filter((t): t is string => typeof t === "string" && t.length > 0))].sort((a, b) =>
    a.localeCompare(b),
  );
}

type ContextOwner = Pick<McpContext, "organizationSlug" | "organizationKind" | "workspaceName" | "notice"> & {
  connectionName?: string | null;
  connectionShortId?: string | null;
};

// Pure: builds the context object from what reachableInstances returned.
// `full` is zeqqat_whoami's shape: every instance and the categories.
export function contextFrom(
  ctx: ContextOwner,
  instances: ReachableInstance[],
  opts: { full?: boolean; stats?: Map<string, CatalogStats> } = {},
): ZeqqatContext {
  const byIntegration = new Map<string, ContextIntegration>();
  for (const i of instances) {
    const name = integrationRef(i.integrationOrgSlug, i.integrationSlug);
    const stats = opts.stats?.get(i.integrationId) ?? { toolCount: 0, categories: [] };
    const entry: ContextIntegration = byIntegration.get(name) ?? {
      name,
      title: i.integrationTitle,
      toolCount: stats.toolCount,
      ...(opts.full ? { categories: stats.categories } : {}),
      instances: [],
    };
    entry.instances.push({
      name: i.alias,
      ...(i.account ? { account: i.account } : {}),
      policy: i.access.mode === "policy" ? i.access.policy.canonical : null,
      policySummary: accessSummary(i.access),
    });
    byIntegration.set(name, entry);
  }
  let integrations = [...byIntegration.values()];
  if (!opts.full && instances.length > FULL_CONTEXT_MAX_INSTANCES) {
    integrations = integrations.map((g) => ({
      ...g,
      instances: [],
      title: `${g.title} (${g.instances.length} instances, call zeqqat_whoami for the list)`,
    }));
  }
  return {
    currentAccount: {
      username: ctx.organizationSlug,
      type: ctx.organizationKind,
      workspace: {
        name: ctx.workspaceName,
        mcpUrl:
          ctx.connectionName && ctx.connectionShortId
            ? {
                name: ctx.connectionName,
                id: ctx.connectionShortId,
                url: connectionUrl(ctx.organizationSlug, ctx.connectionName, ctx.connectionShortId),
              }
            : null,
      },
    },
    integrations,
    missing: opts.full || integrations.length === 0 ? MISSING : MISSING + CATEGORIES_HINT,
    notice: ctx.notice ?? null,
  };
}

export async function buildContext(ctx: McpContext, opts: { full?: boolean } = {}): Promise<ZeqqatContext> {
  const instances = await reachableInstances(ctx);
  const stats = await catalogStats([...new Set(instances.map((i) => i.integrationId))]);
  const context = contextFrom(ctx, instances, { ...opts, stats });
  if (instances.length === 0) context.missing = noAppsYet(`${await dashboardUrl(ctx)}/apps/add`);
  if (!opts.full) return context;
  const [r, currentUser, dashboard] = await Promise.all([releaseStatus(), callerOf(ctx.userId), dashboardUrl(ctx)]);
  const { currentAccount, ...rest } = context;
  return {
    zeqqat: { version: r.current, latest: r.latest, updateAvailable: r.updateAvailable },
    currentUser,
    currentAccount: {
      username: currentAccount.username,
      type: currentAccount.type,
      dashboard: publicUrl().replace(/\/$/, "") + `/${currentAccount.username}`,
      workspace: { name: currentAccount.workspace.name, dashboard, mcpUrl: currentAccount.workspace.mcpUrl },
    },
    ...rest,
  };
}

// The caller's display name and username (their personal account's slug;
// null if they somehow have none). Never their email.
async function callerOf(userId: string | null): Promise<ContextCaller | null> {
  if (!userId) return null;
  const [row] = await db
    .select({ name: user.name, username: organization.slug })
    .from(user)
    .leftJoin(organization, and(eq(organization.ownerUserId, user.id), eq(organization.kind, "personal")))
    .where(eq(user.id, userId))
    .limit(1);
  return row ? { name: row.name, username: row.username ?? null } : null;
}

// The workspace's page in the dashboard, as a full address.
export async function dashboardUrl(ctx: Pick<McpContext, "workspaceId" | "organizationSlug">): Promise<string> {
  const [ws] = await db.select({ slug: workspace.slug }).from(workspace).where(eq(workspace.id, ctx.workspaceId)).limit(1);
  const base = publicUrl().replace(/\/$/, "");
  return ws ? base + wsBase(ctx.organizationSlug, ws.slug) : base + `/${ctx.organizationSlug}`;
}

// The kinds this caller may run on anything this MCP URL reaches. tools/list
// shows only the run tools for these kinds (zeqqat_read, zeqqat_create,
// zeqqat_edit), plus zeqqat_delete always, so a refused delete shows as
// blocked in Activity. The executor checks every call; this only decides the list.
//
// With no app connected yet (pass the caller's role), it's what a first app
// will allow. People connect their AI before any app, and Claude keeps the
// list it fetched until it's connected again: a list that grew with the
// first app would leave the AI unable to use it.
export async function allowedKinds(instances: ReachableInstance[], role?: CallerRole): Promise<Set<"read" | "create" | "edit" | "delete">> {
  const kinds = new Set<"read" | "create" | "edit" | "delete">();
  if (instances.length === 0 && role) {
    for (const k of ["read", "create", "edit"] as const) if (ROLE_CAP[role][k]) kinds.add(k);
  }
  for (const i of instances) {
    if (i.access.mode !== "kinds") continue;
    for (const k of ["read", "create", "edit", "delete"] as const) if (i.access.perm[k]) kinds.add(k);
  }
  for (const i of instances) {
    if (i.access.mode !== "policy" || i.access.policy.allow.length === 0) continue;
    const cap = i.access.roleCap;
    if (!cap.read && !cap.create && !cap.edit && !cap.delete) continue;
    const rows = await db
      .selectDistinct({ kind: apiEndpoint.kind })
      .from(apiEndpoint)
      .where(and(eq(apiEndpoint.integrationId, i.integrationId), inArray(apiEndpoint.name, i.access.policy.allow), isNull(apiEndpoint.removedAt)));
    for (const r of rows) {
      const k = r.kind as "read" | "create" | "edit" | "delete";
      if (cap[k]) kinds.add(k);
    }
  }
  return kinds;
}

export async function mayDelete(instances: ReachableInstance[]): Promise<boolean> {
  return (await allowedKinds(instances)).has("delete");
}

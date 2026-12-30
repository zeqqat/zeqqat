import { and, desc, eq, inArray, notExists } from "drizzle-orm";
import { db } from "../db";
import { connectionGrant, connection, disconnectedInstance, instance, instanceGrant, integration, workspaceInstance } from "../db/schema";
import { addInstanceToPrimaryConnection, type Tx } from "./connections";
import { newId } from "./id";
import { beforeDelete } from "./youtube-data";

// Not a server action on purpose: it takes an organizationId, so it must
// only be called by code that has already checked the caller owns it.
//
// Disconnecting ends Zeqqat's access and nothing else. Deleting the instance
// row removes the encrypted key and, by cascade, every grant for it, so no
// query can reach it by mistake. What it was stays in disconnected_instance,
// and its calls stay in call_log under the same instance id.
export async function disconnectInstances(organizationId: string, ids: string[], byUserId: string | null) {
  if (ids.length === 0) return;
  const afterwards = await beforeDelete(organizationId, ids);
  await db.transaction(async (tx) => {
    // Locked, so pressing Disconnect twice writes one row.
    const going = await tx
      .select({
        instanceId: instance.id,
        organizationId: instance.organizationId,
        alias: instance.alias,
        baseUrl: instance.baseUrl,
        appSlug: integration.slug,
        appName: integration.name,
        appLogo: integration.logoUrl,
        connectedByUserId: instance.createdByUserId,
        connectedAt: instance.createdAt,
      })
      .from(instance)
      .innerJoin(integration, eq(integration.id, instance.integrationId))
      .where(and(eq(instance.organizationId, organizationId), inArray(instance.id, ids)))
      .for("update", { of: instance });
    if (going.length === 0) return;
    const gone = going.map((g) => g.instanceId);
    const usedBy = await tx.select().from(workspaceInstance).where(inArray(workspaceInstance.instanceId, gone));
    await tx.insert(disconnectedInstance).values(
      going.map((g) => ({
        id: newId(),
        ...g,
        workspaceIds: usedBy.filter((u) => u.instanceId === g.instanceId).map((u) => u.workspaceId),
        disconnectedByUserId: byUserId,
      })),
    );
    await tx.delete(instance).where(inArray(instance.id, gone));
  });
  await afterwards();
}

// The id a new instance gets: the one it had before, when this account
// connected the same app at the same address under the same name and later
// disconnected it, so its history goes on where it stopped. Else a new one.
export async function idForInstance(
  tx: Tx | typeof db,
  i: { organizationId: string; integrationId: string; alias: string; baseUrl: string },
): Promise<string> {
  const [before] = await tx
    .select({ id: disconnectedInstance.instanceId })
    .from(disconnectedInstance)
    .innerJoin(integration, and(eq(integration.id, i.integrationId), eq(integration.slug, disconnectedInstance.appSlug)))
    .where(
      and(
        eq(disconnectedInstance.organizationId, i.organizationId),
        eq(disconnectedInstance.alias, i.alias),
        eq(disconnectedInstance.baseUrl, i.baseUrl),
        notExists(tx.select({ id: instance.id }).from(instance).where(eq(instance.id, disconnectedInstance.instanceId))),
      ),
    )
    .orderBy(desc(disconnectedInstance.disconnectedAt))
    .limit(1);
  return before?.id ?? newId();
}

// Lets a workspace use one of its account's instances: the workspace row,
// the workspace-default grant (read, create, edit; delete off) and a place
// on the workspace's first MCP URL, so the URL already pasted into an
// agent picks it up.
export async function giveInstance(tx: Tx | typeof db, workspaceId: string, instanceId: string) {
  await tx.insert(workspaceInstance).values({ workspaceId, instanceId }).onConflictDoNothing();
  await tx.insert(instanceGrant).values({ id: newId(), workspaceId, instanceId, oauthClientId: null }).onConflictDoNothing();
  await addInstanceToPrimaryConnection(workspaceId, instanceId, tx);
}

// The reverse: the workspace can no longer reach the instance, through any
// of its MCP URLs.
export async function takeInstance(tx: Tx | typeof db, workspaceId: string, instanceId: string) {
  await tx.delete(workspaceInstance).where(and(eq(workspaceInstance.workspaceId, workspaceId), eq(workspaceInstance.instanceId, instanceId)));
  await tx.delete(instanceGrant).where(and(eq(instanceGrant.workspaceId, workspaceId), eq(instanceGrant.instanceId, instanceId)));
  const urls = await tx.select({ id: connection.id }).from(connection).where(eq(connection.workspaceId, workspaceId));
  if (urls.length) {
    await tx
      .delete(connectionGrant)
      .where(and(eq(connectionGrant.instanceId, instanceId), inArray(connectionGrant.connectionId, urls.map((u) => u.id))));
  }
}

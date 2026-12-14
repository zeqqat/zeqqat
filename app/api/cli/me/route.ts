import { and, eq } from "drizzle-orm";
import { db } from "../../../../db";
import { instance, integration, organization, workspace } from "../../../../db/schema";
import { publicUrl } from "../../../../lib/env";
import { deviceFromRequest } from "../../../../lib/local-relay";

// `zeqqat status`: who this computer is signed in as and what it serves.
export async function GET(req: Request) {
  const device = await deviceFromRequest(req);
  if (!device) return Response.json({ error: "This computer isn't signed in to Zeqqat. Run `zeqqat login`." }, { status: 401 });
  const [place] = await db
    .select({ account: organization.slug, workspace: workspace.slug, workspaceName: workspace.name })
    .from(workspace)
    .innerJoin(organization, eq(organization.id, workspace.organizationId))
    .where(eq(workspace.id, device.workspaceId));
  const servers = await db
    .select({ server: instance.localServer, alias: instance.alias, app: integration.slug })
    .from(instance)
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .where(and(eq(instance.localDeviceId, device.id)));
  const base = publicUrl().replace(/\/+$/, "");
  return Response.json({
    device: { name: device.name, since: device.createdAt, lastSeenAt: device.lastSeenAt },
    account: place?.account ?? null,
    workspace: place?.workspaceName ?? null,
    dashboard: place ? `${base}/${place.account}/${place.workspace}/apps` : base,
    servers: servers.map((s) => ({ name: s.server, instance: s.alias, app: place ? `@${place.account}/${s.app}` : s.app })),
  });
}

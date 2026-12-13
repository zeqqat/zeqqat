import { redirect } from "next/navigation";
import { AddApp } from "../../../../../components/AddApp";
import { hrefIn, requireWorkspace } from "../../../../../lib/guard";

export const metadata = { title: "Add an app" };

export default async function WorkspaceAddAppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ws } = await requireWorkspace();
  const base = hrefIn(ws);
  // Instances belong to the account, so its owners connect them; a
  // workspace admin may still add an app's tools from its spec.
  const canConnect = ws.orgRole === "owner";
  const canImport = ws.wsRole === "admin";
  if (!canConnect && !canImport) redirect(`${base}/apps`);
  return (
    <AddApp
      base={base}
      account={ws.organizationSlug}
      organizationId={ws.organizationId}
      workspace={{ id: ws.workspaceId, slug: ws.workspaceSlug }}
      canConnect={canConnect}
      canImport={canImport}
      params={await searchParams}
    />
  );
}

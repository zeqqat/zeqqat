import { notFound, redirect } from "next/navigation";
import { CloudKeyCard } from "../../../../components/CloudKeyCard";
import { ConnectAi } from "../../../../components/Onboarding";
import { pendingHandoff } from "../../../../lib/cloud-handoff";
import { primaryConnection } from "../../../../lib/connections";
import { edition } from "../../../../lib/edition";
import { requireUser } from "../../../../lib/guard";
import { wsBase } from "../../../../lib/paths";
import { finishSetup, firstWorkspace, hasAgent, joinedElsewhere, pendingInvitesFor, personalAccountOf } from "../../../../lib/setup";

// Setup on your own account is one step: connect your AI. Apps come after,
// from the workspace it opens. Done once an AI has connected.
export default async function SetupPage({ params }: { params: Promise<{ org: string }> }) {
  const user = await requireUser();
  const { org } = await params;
  const own = await personalAccountOf(user.id);
  if (!own || own.slug !== org) notFound();
  // Installed from zeqqat.com: first, what happens to zeqqat.com's key
  // (lib/cloud-handoff.ts). Then Setup goes on where it was.
  const handoff = edition() === "cloud" ? null : await pendingHandoff(user.id);
  if (handoff) return <CloudKeyCard h={handoff} />;
  const done = own.setupCompletedAt || (await hasAgent(own.id));
  // An invite waiting for this email comes before Setup: Join, or Decline
  // and come back here.
  if (!done && !(await joinedElsewhere(user.id, own.id))) {
    const [invite] = await pendingInvitesFor(user.id);
    if (invite) redirect(`/invites/${invite.id}`);
  }
  const ws = await firstWorkspace(own.id);
  if (done) {
    await finishSetup(own.id);
    redirect(wsBase(own.slug, ws.workspaceSlug));
  }
  const conn = await primaryConnection({ organizationId: own.id, ...ws }, user.id);
  return <ConnectAi mcpUrl={conn.url} urlId={conn.id} />;
}

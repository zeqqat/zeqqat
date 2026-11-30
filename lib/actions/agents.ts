"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { disconnectAgent, getAgent } from "../agent-list";
import { here, requireWorkspace } from "../guard";

// Signs one agent out of its MCP URL (every grant of that person's agent on
// it). Admins can disconnect anyone's agent in the workspace; everyone else
// only their own (getAgent only finds what the viewer may see). It takes
// effect on the agent's next call: lib/mcp-auth.ts refuses revoked grants.
export async function disconnectAgentAction(formData: FormData) {
  const base = await here();
  const { user, ws } = await requireWorkspace();
  const id = formData.get("agent_id")?.toString() ?? "";
  const agent = await getAgent(user.id, ws, id);
  if (!agent) redirect(`${base}/agents`);
  await disconnectAgent(agent, user.id);
  revalidatePath(base, "layout");
  redirect(`${base}/agents?disconnected=1`);
}

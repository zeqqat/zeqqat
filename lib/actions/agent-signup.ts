"use server";

import { redirect } from "next/navigation";
import { approveRequest, denyRequest, requestByLink, tryCode } from "../agent-signup";
import { makeFirstMcpUrl, usableConnections } from "../fixed-mcp";
import { rateLimit } from "../rate-limit";
import { getServerSession } from "../session";

// Allow and Cancel on /oauth/agent (lib/agent-signup.ts). Everything the
// page checked is checked again here: the link, the account, the MCP URL.
async function open(formData: FormData) {
  const token = formData.get("request")?.toString() ?? "";
  const back = `/oauth/agent?request=${encodeURIComponent(token)}`;
  const session = await getServerSession();
  if (!session?.user) redirect(back);
  const found = await requestByLink(token);
  // Another account than the one asked for, or a link that ran out: the
  // page says which.
  if (!found || found.state !== "open" || found.row.email !== session.user.email.toLowerCase()) redirect(back);
  return { token, back, row: found.row, userId: session.user.id };
}

export async function allowAgentAction(formData: FormData) {
  const { token, back, row, userId } = await open(formData);
  if (!(await rateLimit(`agent-code:${userId}`, 30, 10 * 60_000))) redirect(`${back}&error=slow`);

  const typed = await tryCode(row.id, formData.get("code")?.toString() ?? "");
  if (typed === "dead") redirect(back);
  if (typed === "wrong") redirect(`${back}&error=code`);

  const choices = await usableConnections(userId);
  const picked = formData.get("connection_id")?.toString();
  // Someone new has no MCP URL yet: their first is made now, on their yes.
  const conn = choices.length === 0 ? await makeFirstMcpUrl(userId) : choices.find((c) => c.id === picked);
  if (!conn) redirect(`${back}&error=url`);
  const done = await approveRequest({ registrationId: row.id, attemptToken: token, userId, connectionId: conn.id });
  redirect(done ? "/oauth/agent?done=approved" : back);
}

export async function denyAgentAction(formData: FormData) {
  const { row } = await open(formData);
  await denyRequest(row.id);
  redirect("/oauth/agent?done=denied");
}

"use server";

import { redirect } from "next/navigation";
import { makeFirstMcpUrl } from "../fixed-mcp";
import { getServerSession } from "../session";

// "Make my MCP URL" on the sign-in page of zeqqat.com/mcp: the person has
// none yet and asked for one. Back to the same sign-in afterwards.
export async function makeFirstMcpUrlAction(formData: FormData) {
  const session = await getServerSession();
  if (!session?.user) redirect("/signin");
  await makeFirstMcpUrl(session.user.id);
  const back = formData.get("back")?.toString() ?? "";
  redirect(back.startsWith("/oauth/authorize?") ? back : "/");
}

"use server";

import { and, eq, gt } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "../../db";
import { cliLogin } from "../../db/schema";
import { normalizeUserCode } from "../cli-login";
import { requireUser } from "../guard";
import { listUserWorkspaces } from "../workspace";

// Approving a Zeqqat CLI sign-in (/oauth/device). Only an owner of the
// account may: the computer adds instances to the account's catalog, the
// same as "Add app" (requireOrgOwner there).
export async function approveCliLoginAction(formData: FormData) {
  const user = await requireUser();
  const code = normalizeUserCode(formData.get("code")?.toString() ?? "");
  const workspaceId = formData.get("workspace_id")?.toString() ?? "";
  if (!code) redirect("/oauth/device?error=code");
  const ws = (await listUserWorkspaces(user.id)).find((w) => w.workspaceId === workspaceId && w.orgRole === "owner");
  if (!ws) redirect(`/oauth/device?code=${code}&error=workspace`);
  const done = await db
    .update(cliLogin)
    .set({ status: "approved", userId: user.id, workspaceId: ws.workspaceId })
    .where(and(eq(cliLogin.userCode, code), eq(cliLogin.status, "pending"), gt(cliLogin.expiresAt, new Date())))
    .returning({ id: cliLogin.id });
  redirect(done.length ? "/oauth/device?done=approved" : `/oauth/device?error=expired`);
}

export async function denyCliLoginAction(formData: FormData) {
  await requireUser();
  const code = normalizeUserCode(formData.get("code")?.toString() ?? "");
  if (code) {
    await db.update(cliLogin).set({ status: "denied" }).where(and(eq(cliLogin.userCode, code), eq(cliLogin.status, "pending")));
  }
  redirect("/oauth/device?done=denied");
}

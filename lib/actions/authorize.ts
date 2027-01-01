"use server";

import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import { connection } from "../../db/schema";
import { createAuthorizationCode, handedCodeState, type HandedCodeState, type SignIn } from "../oauth";
import { getServerSession } from "../session";
import { sunsetState } from "../connections";
import { homePathFor, mayUseConnection } from "../workspace";

// Allow: a code for the agent, in the address its redirect_uri asks for.
async function approve(formData: FormData): Promise<string> {
  const oauthClientId = formData.get("oauth_client_id")?.toString();
  const redirectUri = formData.get("redirect_uri")?.toString();
  const state = formData.get("state")?.toString() ?? "";
  const codeChallenge = formData.get("code_challenge")?.toString();
  const scope = formData.get("scope")?.toString() ?? "mcp";

  // These were already validated (client exists, redirect_uri registered,
  // S256 challenge present) by the page before it ever rendered a form with
  // these hidden fields, so reaching here with any of them missing means
  // the form was tampered with or something upstream is broken — refuse
  // rather than guess.
  if (!oauthClientId || !redirectUri || !codeChallenge) {
    throw new Error("Malformed authorization request");
  }

  const session = await getServerSession();
  if (!session?.user) redirect("/signin");

  // Signing in for a connection URL: the connection fixes the workspace,
  // and the person must be in that workspace. Re-checked here, not trusted
  // from the page.
  const connectionId = formData.get("connection_id")?.toString() || null;
  if (!connectionId) throw new Error("Sign-ins are always for one connection URL");
  const conn = await db.query.connection.findFirst({
    where: and(eq(connection.id, connectionId), isNull(connection.deletedAt)),
  });
  if (!conn || sunsetState(conn) === "cutoff" || conn.authMode !== "members") throw new Error("Unknown connection");
  if (!(await mayUseConnection(session.user.id, conn.id, conn.workspaceId))) throw new Error("Not on this MCP URL");
  const workspaceId = conn.workspaceId;

  const code = await createAuthorizationCode({
    oauthClientId,
    userId: session.user.id,
    workspaceId,
    connectionId,
    redirectUri,
    codeChallenge,
    scope,
  });

  const url = new URL(redirectUri);
  url.searchParams.set("code", code);
  if (state) url.searchParams.set("state", state);
  return url.toString();
}

export async function authorizeAction(formData: FormData) {
  redirect(await approve(formData));
}

// For an app that listens on nothing (lib/paste-back.ts): the same address,
// shown to the person instead of opened.
export async function authorizeByHandAction(_before: string | null, formData: FormData): Promise<string | null> {
  return approve(formData);
}

// Did the app get in? Asked by that page while it is open, and by Done. Only
// ever looks at the signed-in person's own sign-ins.
export async function checkHandedAction(signIn: SignIn, code: string | null): Promise<{ state: HandedCodeState | "signed_out"; home: string }> {
  const session = await getServerSession();
  if (!session?.user) return { state: "signed_out", home: "/signin" };
  const state = await handedCodeState(signIn, code, session.user.id);
  return { state, home: state === "connected" ? await homePathFor(session.user.id) : "" };
}

export async function denyAction(formData: FormData) {
  const redirectUri = formData.get("redirect_uri")?.toString();
  const state = formData.get("state")?.toString() ?? "";

  if (!redirectUri) {
    redirect("/");
  }

  const url = new URL(redirectUri);
  url.searchParams.set("error", "access_denied");
  if (state) url.searchParams.set("state", state);
  redirect(url.toString());
}

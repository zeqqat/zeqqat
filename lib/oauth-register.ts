import { and, eq, inArray, like, lt, notExists } from "drizzle-orm";
import { db } from "../db";
import { oauthClient, oauthGrant } from "../db/schema";
import { newId } from "./id";
import { randomToken } from "./oauth-crypto";

// Dynamic Client Registration (RFC 7591), next to CIMD. Clients that don't
// do CIMD (Gemini, Perplexity and most MCP clients outside Claude) register
// here first and get a client_id we issue. Public clients only: no secret,
// PKCE on every authorize, same as CIMD clients.
//
// Anyone can call it, so three limits: a rate limit per IP (the route), a
// cap on what a registration may hold, and unused registrations (no grant
// after a day) are deleted on the next registration.

export const DCR_PREFIX = "zq_dcr_";
const UNUSED_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_REDIRECTS = 10;
const MAX_URI_LENGTH = 2000;

export class RegistrationError extends Error {
  constructor(
    public code: "invalid_redirect_uri" | "invalid_client_metadata",
    message: string,
  ) {
    super(message);
  }
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const BANNED_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:", "ftp:", "ws:", "wss:"]);

// https anywhere; http only to loopback (RFC 8252 native apps); a private-use
// scheme like com.example.app:/callback or cursor://... for native apps that
// can't run a loopback server. Never a fragment.
export function redirectUriAllowed(uri: string): boolean {
  if (typeof uri !== "string" || uri.length > MAX_URI_LENGTH) return false;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.hash) return false;
  if (u.protocol === "https:") return Boolean(u.hostname);
  if (u.protocol === "http:") return LOOPBACK.has(u.hostname);
  if (BANNED_SCHEMES.has(u.protocol)) return false;
  // Private-use schemes need a dot (reverse domain) or are a known app's.
  const scheme = u.protocol.slice(0, -1);
  return /^[a-z][a-z0-9+.-]*$/.test(scheme) && (scheme.includes(".") || /^(cursor|vscode|vscode-insiders|windsurf|zed)$/.test(scheme));
}

// What the dashboard and the consent screen call this client. The name a
// client sends is its own claim, so when every redirect goes to one https
// host (or one domain), that is shown instead (the code can only go there). Native
// apps (loopback or a private scheme) keep their name, capped.
export function registeredName(clientName: unknown, redirectUris: string[]): string {
  const hosts = new Set<string>();
  let allHttps = true;
  for (const r of redirectUris) {
    const u = new URL(r);
    if (u.protocol === "https:") hosts.add(u.host);
    else allHttps = false;
  }
  if (allHttps && hosts.size === 1) return [...hosts][0];
  // Several https hosts under one domain (the Gemini app sends six, all on
  // oauth-redirect*.googleusercontent.com): that domain.
  if (allHttps && hosts.size > 1) {
    const domains = new Set([...hosts].map((h) => h.split(":")[0].split(".").slice(-2).join(".")));
    if (domains.size === 1) return [...domains][0];
  }
  const name = typeof clientName === "string" ? clientName.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40) : "";
  return name || "An MCP app";
}

export type RegisteredClient = {
  client_id: string;
  client_id_issued_at: number;
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: "none";
  scope: string;
};

export async function registerClient(body: unknown): Promise<RegisteredClient> {
  if (!body || typeof body !== "object") throw new RegistrationError("invalid_client_metadata", "Send the client metadata as a JSON object.");
  const meta = body as Record<string, unknown>;
  const uris = meta.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0) throw new RegistrationError("invalid_redirect_uri", "redirect_uris must list at least one URI.");
  if (uris.length > MAX_REDIRECTS) throw new RegistrationError("invalid_redirect_uri", `At most ${MAX_REDIRECTS} redirect_uris.`);
  const bad = uris.find((u) => !redirectUriAllowed(u as string));
  if (bad !== undefined) {
    throw new RegistrationError(
      "invalid_redirect_uri",
      `${String(bad).slice(0, 200)} is not allowed: use https, http on localhost, or an app's own scheme.`,
    );
  }
  const grants = meta.grant_types;
  if (grants !== undefined && (!Array.isArray(grants) || grants.some((g) => g !== "authorization_code" && g !== "refresh_token"))) {
    throw new RegistrationError("invalid_client_metadata", "Only the authorization_code and refresh_token grant types are supported.");
  }
  const redirectUris = [...new Set(uris as string[])];
  const name = registeredName(meta.client_name, redirectUris);
  const softwareId = typeof meta.software_id === "string" ? meta.software_id.slice(0, 200) : null;

  await deleteUnused();

  const clientId = `${DCR_PREFIX}${randomToken(24)}`;
  const [row] = await db
    .insert(oauthClient)
    .values({ id: newId(), clientId, clientName: name, redirectUris, softwareId })
    .returning();

  // RFC 7591 lets the server change what was asked for: every client here
  // is public, so the answer says "none" whatever the request said.
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(row.registeredAt.getTime() / 1000),
    client_name: name,
    redirect_uris: redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: "mcp",
  };
}

// Registrations nobody ever signed in with are dead weight; clear those
// older than a day. Only ours (the prefix), never a CIMD client.
async function deleteUnused() {
  const cutoff = new Date(Date.now() - UNUSED_TTL_MS);
  try {
    const stale = await db
      .select({ id: oauthClient.id })
      .from(oauthClient)
      .where(
        and(
          like(oauthClient.clientId, `${DCR_PREFIX}%`),
          lt(oauthClient.registeredAt, cutoff),
          notExists(db.select({ x: oauthGrant.id }).from(oauthGrant).where(eq(oauthGrant.oauthClientId, oauthClient.id))),
        ),
      )
      .limit(500);
    if (stale.length) await db.delete(oauthClient).where(inArray(oauthClient.id, stale.map((s) => s.id)));
  } catch {
    // Cleanup never blocks a registration.
  }
}

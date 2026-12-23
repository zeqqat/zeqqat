import { createHmac, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { agentRegistration, oauthClient, oauthGrant, oauthToken } from "../db/schema";
import { AGENT_CLIENT_PREFIX } from "./agent-live";
import { newUserCode, normalizeUserCode } from "./cli-login";
import { getConnectionById, sunsetState } from "./connections";
import { publicUrl } from "./env";
import { isFixedResource } from "./fixed-mcp";
import { newId } from "./id";
import { AGENT_TOKEN_TTL_MS } from "./mcp-auth";
import { connectionFromResource, noteConnect, OAuthError } from "./oauth";
import { randomToken, sha256Hex, timingSafeEqual } from "./oauth-crypto";
import { mayUseConnection } from "./workspace";

// An AI signing its person up, or in, from a pasted prompt. The open
// standard is auth.md (github.com/workos/auth.md, v0.6.0); Zeqqat takes its
// `service_auth` way in, the one for an AI that only knows an email:
//
//  1. POST /agent/identity with the email. The AI gets a claim token (its
//     own, never shown), a short code and a link.
//  2. The person opens the link (/oauth/agent), signs in or signs up, types
//     the code and presses Allow. The code goes from the AI to Zeqqat,
//     never back: nobody is ever asked to hand a sign-in code to an AI.
//  3. The AI, polling /oauth/token with its claim token, gets an access
//     token for the MCP URL the person allowed.
//
// What comes out is an ordinary grant on one MCP URL, so policies,
// Activity, the Agents page and Disconnect treat it like any other agent.
// `zeqqat login` (lib/cli-login.ts) is the same idea for the CLI, which
// gets a different kind of access.

export const CLAIM_GRANT = "urn:workos:agent-auth:grant-type:claim";
export const JWT_BEARER_GRANT = "urn:ietf:params:oauth:grant-type:jwt-bearer";

export const CODE_TTL_MS = 10 * 60_000;
// How long the AI may ask for a new code, or collect what was approved.
export const REGISTRATION_TTL_MS = 60 * 60_000;
export const POLL_INTERVAL_S = 5;
export const MAX_CODE_TRIES = 5;
const ASSERTION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SCOPE = "mcp";

export class AgentSignupError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

type Registration = typeof agentRegistration.$inferSelect;

export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (s.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) return null;
  return s;
}

// The name an AI gives itself, made safe to show. No dots except inside a
// version number: elsewhere in Zeqqat a name like "claude.ai" means a host
// that was checked, and this one never is.
export function cleanAgentName(raw: unknown): string {
  if (typeof raw !== "string") return "An AI agent";
  const s = raw
    .replace(/[^\p{L}\p{N} .()+_-]+/gu, " ")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40)
    .trim();
  return s || "An AI agent";
}

const codeHash = (registrationId: string, code: string) => sha256Hex(`${registrationId}:${code}`);

function newCeremony(registrationId: string) {
  const attemptToken = `zq_req_${randomToken(24)}`;
  const userCode = newUserCode();
  return {
    columns: {
      attemptTokenHash: sha256Hex(attemptToken),
      userCodeHash: codeHash(registrationId, userCode),
      attempts: 0,
      codeExpiresAt: new Date(Date.now() + CODE_TTL_MS),
    },
    claim: {
      user_code: userCode,
      expires_in: CODE_TTL_MS / 1000,
      verification_uri: `${publicUrl()}/oauth/agent?request=${attemptToken}`,
      interval: POLL_INTERVAL_S,
    },
  };
}

// POST /agent/identity. The answer is the same whether or not the email has
// an account, and no email is sent.
export async function registerAgent(body: unknown) {
  const b = (typeof body === "object" && body ? body : {}) as Record<string, unknown>;
  if (b.type === "anonymous") throw new AgentSignupError("anonymous_not_enabled", "Zeqqat needs the person's email. Use type service_auth.");
  if (b.type === "identity_assertion") throw new AgentSignupError("issuer_not_enabled", "Zeqqat trusts no identity providers here. Use type service_auth.");
  if (b.type !== "service_auth") throw new AgentSignupError("invalid_request", "type must be service_auth.");
  const email = cleanEmail(b.login_hint);
  if (!email) throw new AgentSignupError("invalid_login_hint", "login_hint must be the person's email address.");

  await deleteOld();
  const id = newId();
  const claimToken = `zq_claim_${randomToken()}`;
  const { columns, claim } = newCeremony(id);
  const expiresAt = new Date(Date.now() + REGISTRATION_TTL_MS);
  await db.insert(agentRegistration).values({ id, claimTokenHash: sha256Hex(claimToken), email, clientName: cleanAgentName(b.client_name), expiresAt, ...columns });
  return {
    registration_id: id,
    registration_type: "service_auth",
    claim_url: `${publicUrl()}/agent/identity/claim`,
    claim_token: claimToken,
    claim_token_expires: expiresAt.toISOString(),
    post_claim_scopes: [SCOPE],
    claim,
  };
}

const byClaimToken = (token: unknown) =>
  typeof token === "string" && token ? db.query.agentRegistration.findFirst({ where: eq(agentRegistration.claimTokenHash, sha256Hex(token.trim())) }) : undefined;

// POST /agent/identity/claim: a fresh code and link for the same request,
// when the first ran out. The old link stops working.
export async function renewClaim(body: unknown) {
  const b = (typeof body === "object" && body ? body : {}) as Record<string, unknown>;
  const row = await byClaimToken(b.claim_token);
  // The email must match the first one; one answer for both, so a claim
  // token never confirms an email.
  if (!row || (b.email !== undefined && cleanEmail(b.email) !== row.email)) {
    throw new AgentSignupError("invalid_claim_token", "Unknown claim_token, or another email than the first time. Start again at /agent/identity.");
  }
  if (row.expiresAt.getTime() < Date.now()) throw new AgentSignupError("claim_expired", "This request has run out. Start again at /agent/identity.", 410);
  const { columns, claim } = newCeremony(row.id);
  const [won] = await db
    .update(agentRegistration)
    .set(columns)
    .where(and(eq(agentRegistration.id, row.id), eq(agentRegistration.status, "pending")))
    .returning({ id: agentRegistration.id });
  if (!won) throw new AgentSignupError("claimed_or_in_flight", "The person already answered this request. Poll the token endpoint.", 409);
  return { registration_id: row.id, status: "initiated", expires_at: row.expiresAt.toISOString(), claim_attempt: claim };
}

export type LinkState = "open" | "code_dead" | "gone";

// What the link in the person's hands points at.
export async function requestByLink(attemptToken: string | undefined): Promise<{ row: Registration; state: LinkState } | null> {
  if (!attemptToken) return null;
  const row = await db.query.agentRegistration.findFirst({ where: eq(agentRegistration.attemptTokenHash, sha256Hex(attemptToken)) });
  if (!row) return null;
  if (row.status !== "pending" || row.expiresAt.getTime() < Date.now()) return { row, state: "gone" };
  if (row.codeExpiresAt.getTime() < Date.now() || row.attempts >= MAX_CODE_TRIES) return { row, state: "code_dead" };
  return { row, state: "open" };
}

// Checks a typed code. The try is counted before it is compared, in one
// statement, so parallel guesses can't get more than MAX_CODE_TRIES.
export async function tryCode(registrationId: string, typed: string): Promise<"ok" | "wrong" | "dead"> {
  const code = normalizeUserCode(typed);
  if (!code) return "wrong"; // not a code at all: costs no try
  const [row] = await db
    .update(agentRegistration)
    .set({ attempts: sql`${agentRegistration.attempts} + 1` })
    .where(
      and(
        eq(agentRegistration.id, registrationId),
        eq(agentRegistration.status, "pending"),
        lt(agentRegistration.attempts, MAX_CODE_TRIES),
        gt(agentRegistration.codeExpiresAt, new Date()),
        gt(agentRegistration.expiresAt, new Date()),
      ),
    )
    .returning({ hash: agentRegistration.userCodeHash, attempts: agentRegistration.attempts });
  if (!row) return "dead";
  if (timingSafeEqual(row.hash, codeHash(registrationId, code))) return "ok";
  return row.attempts >= MAX_CODE_TRIES ? "dead" : "wrong";
}

// The person said yes. `attemptToken` ties it to the link they had open: a
// link replaced in the meantime can't be approved.
export async function approveRequest(p: { registrationId: string; attemptToken: string; userId: string; connectionId: string }): Promise<boolean> {
  const done = await db
    .update(agentRegistration)
    .set({ status: "approved", userId: p.userId, connectionId: p.connectionId, expiresAt: new Date(Date.now() + REGISTRATION_TTL_MS) })
    .where(and(eq(agentRegistration.id, p.registrationId), eq(agentRegistration.attemptTokenHash, sha256Hex(p.attemptToken)), eq(agentRegistration.status, "pending")))
    .returning({ id: agentRegistration.id });
  return done.length > 0;
}

export async function denyRequest(registrationId: string): Promise<void> {
  await db
    .update(agentRegistration)
    .set({ status: "denied" })
    .where(and(eq(agentRegistration.id, registrationId), eq(agentRegistration.status, "pending")));
}

// POST /oauth/token with the claim grant: one poll. The tokens are made
// here, the one time an approved request is collected, so they never sit in
// the database and nothing is connected before the AI comes back for it.
export async function pollClaim(claimToken: string | undefined) {
  const row = await byClaimToken(claimToken);
  if (!row || row.status === "claimed") throw new OAuthError("invalid_grant", "Unknown claim_token, or its access was already collected. Start again at /agent/identity.");
  if (row.status === "denied") throw new OAuthError("access_denied", "The person said no.");
  if (row.expiresAt.getTime() < Date.now()) throw new OAuthError("expired_token", "This request has run out. Start again at /agent/identity.");
  if (row.status === "pending") {
    const last = row.lastPolledAt?.getTime() ?? 0;
    await db.update(agentRegistration).set({ lastPolledAt: new Date() }).where(eq(agentRegistration.id, row.id));
    if (row.codeExpiresAt.getTime() < Date.now() || row.attempts >= MAX_CODE_TRIES) {
      throw new OAuthError("expired_token", "The code has run out or was typed wrong too often. Get a new one at /agent/identity/claim with the same claim_token.");
    }
    // A second of slack: a loop that sleeps exactly the interval is fine.
    if (Date.now() - last < (POLL_INTERVAL_S - 1) * 1000) throw new OAuthError("slow_down", `Poll every ${POLL_INTERVAL_S} seconds.`);
    throw new OAuthError("authorization_pending", "The person hasn't allowed it yet.");
  }

  // Approved. Still theirs to give, right now?
  const conn = row.connectionId ? await getConnectionById(row.connectionId) : null;
  if (!row.userId || !conn || conn.deletedAt || conn.authMode !== "members" || sunsetState(conn) === "cutoff" || !(await mayUseConnection(row.userId, conn.id, conn.workspaceId))) {
    throw new OAuthError("invalid_grant", "The MCP URL behind this approval is gone. Start again at /agent/identity.");
  }
  const userId = row.userId;
  const client = { id: newId(), clientId: `${AGENT_CLIENT_PREFIX}${randomToken(16)}`, clientName: row.clientName };
  const grantId = newId();
  const tokens = await db.transaction(async (tx) => {
    const [won] = await tx
      .update(agentRegistration)
      .set({ status: "claimed" })
      .where(and(eq(agentRegistration.id, row.id), eq(agentRegistration.status, "approved")))
      .returning({ id: agentRegistration.id });
    if (!won) return null;
    await tx.insert(oauthClient).values({ ...client, redirectUris: [] });
    await tx.insert(oauthGrant).values({ id: grantId, oauthClientId: client.id, userId, organizationId: conn.organizationId, workspaceId: conn.workspaceId, connectionId: conn.id, scope: SCOPE });
    const access = await issueAgentToken(grantId, tx);
    const assertion = signAssertion(grantId);
    await tx.insert(oauthToken).values({ id: newId(), grantId, kind: "assertion", tokenHash: sha256Hex(assertion.jwt), expiresAt: assertion.expiresAt });
    return { ...access, identity_assertion: assertion.jwt, assertion_expires: assertion.expiresAt.toISOString() };
  });
  if (!tokens) throw new OAuthError("invalid_grant", "This access was already collected. Start again at /agent/identity.");
  await noteConnect({ id: grantId, created: true }, client, userId, conn.id).catch(() => {});
  return tokens;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function issueAgentToken(grantId: string, tx: Tx | typeof db = db) {
  const raw = `zq_agent_${randomToken()}`;
  await tx.insert(oauthToken).values({ id: newId(), grantId, kind: "agent", tokenHash: sha256Hex(raw), expiresAt: new Date(Date.now() + AGENT_TOKEN_TTL_MS) });
  return { access_token: raw, token_type: "Bearer", expires_in: AGENT_TOKEN_TTL_MS / 1000, scope: SCOPE };
}

// The identity assertion: a JWT Zeqqat signs for itself. The database row
// (its hash) is what decides; the signature only turns away made-up ones
// before a lookup.
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
function assertionSignature(signed: string): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const key = createHmac("sha256", secret).update("zeqqat agent identity assertion").digest();
  return createHmac("sha256", key).update(signed).digest("base64url");
}
function signAssertion(grantId: string) {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + ASSERTION_TTL_MS / 1000;
  const signed = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ iss: publicUrl(), aud: `${publicUrl()}/oauth/token`, sub: grantId, iat: now, exp, jti: randomBytes(16).toString("hex") })}`;
  return { jwt: `${signed}.${assertionSignature(signed)}`, expiresAt: new Date(exp * 1000) };
}

// POST /oauth/token, RFC 7523: the assertion for a new access token, when
// the old one ran out or was revoked by the AI itself. A disconnect in
// Zeqqat ends both.
export async function exchangeAssertion(p: { assertion: string; resource?: string }) {
  const bad = () => new OAuthError("invalid_grant", "This assertion is unknown, has run out or was disconnected in Zeqqat. Start again at /agent/identity.");
  const jwt = p.assertion.trim();
  const cut = jwt.lastIndexOf(".");
  if (cut < 0 || !timingSafeEqual(jwt.slice(cut + 1), assertionSignature(jwt.slice(0, cut)))) throw bad();
  const row = await db.query.oauthToken.findFirst({
    where: and(eq(oauthToken.tokenHash, sha256Hex(jwt)), eq(oauthToken.kind, "assertion"), isNull(oauthToken.revokedAt), gt(oauthToken.expiresAt, new Date())),
  });
  if (!row) throw bad();
  const grant = await db.query.oauthGrant.findFirst({ where: eq(oauthGrant.id, row.grantId) });
  if (!grant || grant.revokedAt) throw bad();
  if (p.resource && !isFixedResource(p.resource)) {
    const conn = await connectionFromResource(p.resource);
    if (!conn || conn.id !== grant.connectionId) throw new OAuthError("invalid_target", "This access is for another address.");
  }
  return issueAgentToken(grant.id);
}

// Requests are short-lived; clear the ones that ran out over a day ago.
async function deleteOld() {
  await db
    .delete(agentRegistration)
    .where(lt(agentRegistration.expiresAt, new Date(Date.now() - 24 * 60 * 60_000)))
    .catch(() => {});
}

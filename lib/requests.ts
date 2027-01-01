import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "../db";
import { agentRequest } from "../db/schema";
import { UNKNOWN_MODEL } from "./activity-format";
import { newId } from "./id";
import { scrubSecrets } from "./scrub";

// Requests group calls on the Activity page (project doc
// activity-request-card-v1). The agent gives a one-line `reason` on every
// search, describe and run call, worded the same for every call it makes
// for one user request; Zeqqat does the grouping.

// A reason that reappears after this long starts a new request: the same
// sentence an hour later is a new thing the user asked for.
export const REQUEST_WINDOW_MS = 30 * 60 * 1000;

export const MAX_REASON_CHARS = 300;

// The built-ins a reason is required on. whoami, policy and docs take one
// optionally, so they join the request when the agent passes it.
export const REASON_REQUIRED = new Set(["search", "describe", "read", "create", "edit", "delete", "secret", "import", "feedback"]);

export const REASON_DESCRIPTION =
  "Required. One line saying what the user asked you to do, in plain words (e.g. \"Redeploy My App so the new env vars take effect\"). Use exactly the same wording on every call you make for the same request, including lookups and checks along the way: write what the user asked, not the step you are on (not \"Inspect My App's env before adding DATABASE_URL\"). People read it in the Zeqqat activity log, one entry per reason.";

export const REASON_MISSING =
  "reason is required: one line saying what the user asked you to do, worded the same on every call for this request (e.g. \"Redeploy My App so the new env vars take effect\"). Call again with reason set. Zeqqat shows it to the people who audit this MCP URL.";

// Trimmed, single-spaced, scrubbed and capped, or null when there is
// nothing left. Pure, so it is tested directly.
export function normalizeReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = scrubSecrets(raw.replace(/\s+/g, " ").trim());
  if (!cleaned) return null;
  return cleaned.length > MAX_REASON_CHARS ? `${cleaned.slice(0, MAX_REASON_CHARS - 1)}…` : cleaned;
}

export const MAX_MODEL_CHARS = 60;

// No example name on purpose: a model that isn't told what it is tends to
// repeat whichever name it last read.
export const MODEL_DESCRIPTION =
  "Required. The LLM you run as, as named in your system prompt, else \"unknown\". Never guess.";

const NOT_A_MODEL = /^(unknown|unsure|not sure|none|null|undefined|n\/?a|model|llm|ai|assistant|an? (ai|llm|language) (model|assistant)|(large )?language model)\.?$/i;

// The agent's answer as a short label: "unknown" when it says it doesn't
// know, null when it said nothing. The schema requires the field, but a call
// without it still runs: agents keep an old tool list until someone
// reconnects them, and a label is no reason to stop their work. MCP never
// says which LLM is behind an agent, so this is the only place it can come
// from, and it is a claim, not proof. Pure, so it is tested directly.
export function normalizeModel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = scrubSecrets(raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim());
  if (!cleaned) return null;
  if (NOT_A_MODEL.test(cleaned)) return UNKNOWN_MODEL;
  return cleaned.length > MAX_MODEL_CHARS ? `${cleaned.slice(0, MAX_MODEL_CHARS - 1)}…` : cleaned;
}

// The request this call belongs to: the open one with the same person,
// agent and reason, or a new one. Public connections have no person, so
// they group by connection instead.
export async function resolveRequest(params: {
  userId: string | null;
  oauthClientId: string | null;
  connectionId: string;
  reason: string;
  chatId?: string | null;
  model?: string | null;
  clientApp?: string | null;
}): Promise<string> {
  const since = new Date(Date.now() - REQUEST_WINDOW_MS);
  const who = params.userId
    ? eq(agentRequest.userId, params.userId)
    : and(isNull(agentRequest.userId), eq(agentRequest.connectionId, params.connectionId));
  const client = params.oauthClientId ? eq(agentRequest.oauthClientId, params.oauthClientId) : isNull(agentRequest.oauthClientId);
  // Two agents sharing one sign-in (lib/harness.ts) never share a request.
  const app = params.clientApp ? or(isNull(agentRequest.clientApp), eq(agentRequest.clientApp, params.clientApp)) : undefined;

  const [open] = await db
    .select({ id: agentRequest.id, chatId: agentRequest.chatId, model: agentRequest.model })
    .from(agentRequest)
    .where(and(who, client, app, eq(agentRequest.reason, params.reason), gt(agentRequest.lastCallAt, since)))
    .orderBy(desc(agentRequest.lastCallAt))
    .limit(1);

  if (open) {
    await db
      .update(agentRequest)
      .set({ lastCallAt: new Date(), ...(params.chatId && !open.chatId ? { chatId: params.chatId } : {}), ...(params.clientApp ? { clientApp: params.clientApp } : {}), ...(params.model && (params.model !== UNKNOWN_MODEL || !open.model) ? { model: params.model } : {}) })
      .where(eq(agentRequest.id, open.id));
    return open.id;
  }

  const id = newId();
  await db.insert(agentRequest).values({
    id,
    userId: params.userId,
    oauthClientId: params.oauthClientId,
    connectionId: params.userId ? null : params.connectionId,
    reason: params.reason,
    chatId: params.chatId ?? null,
    model: params.model ?? null,
    clientApp: params.clientApp ?? null,
  });
  return id;
}

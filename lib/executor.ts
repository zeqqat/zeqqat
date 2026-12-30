import { runToolName } from "./tool-names";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { callLog, instance, integrationApiSpecSnapshot } from "../db/schema";
import { endpointNames, findEndpoint, findEndpoints, integrationRef } from "./catalog";
import { cutJson, cutTextEnds } from "./trim";
import { applyRules, explainError, pagedToolFor, rulesFor } from "./integration-rules";
import { NotSent } from "./not-sent";
import { answerOf } from "./answer";
import { capJson } from "./call-log";
import { FileKeeper } from "./made-files";
import type { McpContext } from "./mcp-auth";
import { dashboardUrl, reachableInstances } from "./mcp-context";
import { accessFor, toolAllowed, type InstanceAccess } from "./policies";
import { decryptCredential } from "./crypto";
import { instanceSecret, isOAuthSecret, McpOAuthError, SignInEnded, signInRefused } from "./mcp-oauth";
import { allowedExtraOrigin } from "./oauth-apps";
import { newId } from "./id";
import { callMcpTool, McpError, McpNotSent } from "./mcp-proxy";
import { RelayError, relayToolCall } from "./local-relay";
import { STUDIO_REF } from "./paid/settings";
import { runStudio } from "./paid/studio";
import { REDACTED, scrubSecrets } from "./scrub";
import { HandleMinter, resolveHandles } from "./secret-handles";

import { inWorkspace } from "./instance-scope";
import { reportFirstToolCall } from "./umami";

// Who edits policies, by the owning account's type: a personal account
// has exactly one owner; an organization has owners.
export function policyEditors(ctx: Pick<McpContext, "organizationSlug" | "organizationKind">): string {
  return ctx.organizationKind === "personal"
    ? `the owner, @${ctx.organizationSlug}`
    : `an owner of @${ctx.organizationSlug}`;
}

type Ctx = Pick<
  McpContext,
  | "organizationId"
  | "organizationSlug"
  | "organizationKind"
  | "workspaceId"
  | "oauthClientId"
  | "userId"
  | "connectionId"
  | "callerRole"
  | "reason"
  | "requestId"
  | "loopLapId"
>;

// What every built-in tool returns. lib/mcp-server.ts turns it into an
// MCP result: the context first, then `text`, with `data` as
// structuredContent.result on success. Errors are text only.
//
// `sent` says what became of a failed call, for a workflow deciding whether
// it may try again (lib/workflows): not set = nothing was sent to the app;
// "refused" = the app answered that it didn't do it; "maybe" = no clear
// answer, so a call that changes something may have gone through.
export type ToolResult =
  | { ok: true; text: string; data: unknown }
  | { ok: false; text: string; sent?: "refused" | "maybe"; httpStatus?: number };

export function toolOk(data: unknown, text?: string): ToolResult {
  return { ok: true, data, text: text ?? JSON.stringify(data, null, 2) };
}

export function toolError(text: string, more: { sent?: "refused" | "maybe"; httpStatus?: number } = {}): ToolResult {
  return { ok: false, text, ...more };
}

// What an HTTP error says about whether the app did it. A 4xx (and a tool
// error from an MCP server, logged as 422) is a no. A 5xx or a 408 can come
// after the work was done.
export function sentByStatus(status: number): "refused" | "maybe" {
  return status >= 500 || status === 408 ? "maybe" : "refused";
}

// A request that never left: no such host, nothing listening, a bad
// certificate. Anything else (a timeout, a dropped connection) may have
// arrived.
export function neverLeft(err: unknown): boolean {
  if (err instanceof McpNotSent || err instanceof NotSent) return true;
  const code = String((err as { cause?: { code?: string }; code?: string })?.cause?.code ?? (err as { code?: string })?.code ?? "");
  return /^(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT|CERT_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO|ERR_TLS)/.test(code);
}

// A very small number of addresses that stay blocked even for an instance
// the workspace owner explicitly configured — the cloud metadata endpoint
// is the one SSRF target dangerous enough to deny unconditionally. Beyond
// that, instance.baseUrl is owner-entered trusted data, never
// model-supplied, so there's no attacker-controlled redirect surface here
// the way there would be if `args` could influence the request target.
const ALWAYS_BLOCKED_HOSTS = new Set(["169.254.169.254", "metadata.google.internal"]);

// What the log records about the call's setting, copied at call time so
// later changes (a renamed instance, an edited policy) don't rewrite history.
type CallSetting = {
  instanceAlias?: string | null;
  policyName?: string | null;
  policyVersion?: number | null;
  specRelease?: string | null;
};

async function logCall(
  ctx: Ctx,
  fields: CallSetting & {
    toolName: string;
    instanceId: string | null;
    apiEndpointId: string | null;
    outcome: "running" | "ok" | "error" | "blocked";
    httpStatus?: number;
    durationMs: number;
    requestArgs?: unknown;
    responseBody?: unknown;
    errorMessage?: string;
    outboundRequest?: unknown;
  },
): Promise<string> {
  const id = newId();
  await db.insert(callLog).values({
    id,
    organizationId: ctx.organizationId,
    workspaceId: ctx.workspaceId,
    oauthClientId: ctx.oauthClientId,
    userId: ctx.userId,
    connectionId: ctx.connectionId,
    requestId: ctx.requestId ?? null,
    loopLapId: ctx.loopLapId ?? null,
    reason: ctx.reason ?? null,
    callerRole: ctx.callerRole,
    toolName: fields.toolName,
    instanceId: fields.instanceId,
    instanceAlias: fields.instanceAlias ?? null,
    apiEndpointId: fields.apiEndpointId,
    policyName: fields.policyName ?? null,
    policyVersion: fields.policyVersion ?? null,
    specRelease: fields.specRelease ?? null,
    outcome: fields.outcome,
    httpStatus: fields.httpStatus,
    durationMs: fields.durationMs,
    requestArgs: capJson(fields.requestArgs),
    responseBody: capJson(fields.responseBody),
    outboundRequest: fields.outboundRequest === undefined ? null : capJson(fields.outboundRequest),
    errorMessage: fields.errorMessage,
  });
  return id;
}

// The one update a log row ever gets: a running call reaching its outcome.
async function finishCall(
  id: string,
  fields: { outcome: "ok" | "error"; httpStatus?: number; durationMs: number; responseBody?: unknown; errorMessage?: string },
) {
  await db
    .update(callLog)
    .set({
      outcome: fields.outcome,
      httpStatus: fields.httpStatus,
      durationMs: fields.durationMs,
      responseBody: capJson(fields.responseBody),
      errorMessage: fields.errorMessage,
    })
    .where(eq(callLog.id, id));
}

function policyOf(access: InstanceAccess): Pick<CallSetting, "policyName" | "policyVersion"> {
  return access.mode === "policy"
    ? { policyName: access.policy.canonical, policyVersion: access.policy.version }
    : { policyName: null, policyVersion: null };
}

async function releaseOf(snapshotId: string | null): Promise<string | null> {
  if (!snapshotId) return null;
  const snap = await db.query.integrationApiSpecSnapshot.findFirst({
    where: eq(integrationApiSpecSnapshot.id, snapshotId),
    columns: { release: true },
  });
  return snap?.release ?? null;
}

// The outbound request as stored and shown on the call page. The
// credential header is listed by name; its value never reaches the log.
export function describeOutbound(
  method: string,
  url: URL,
  body: string | undefined,
  credentialHeader: string,
): Record<string, unknown> {
  const base = `${url.origin}${url.pathname}`;
  const query = Object.fromEntries(url.searchParams.entries());
  const out: Record<string, unknown> = { method, url: base };
  if (Object.keys(query).length) out.query = query;
  if (body !== undefined) out.body = scrubSecrets(safeJson(body) ?? body);
  out.headers = { [credentialHeader.toLowerCase()]: REDACTED, "content-type": "application/json" };
  return out;
}

function credentialHeaderName(scheme: { type: string; in?: string; name?: string }): string {
  if (scheme.type === "apiKey" && scheme.in === "header" && scheme.name) return scheme.name;
  if (scheme.type === "apiKey" && scheme.in === "query" && scheme.name) return `query:${scheme.name}`;
  return "Authorization";
}

// Re-checked on every call, never cached from tools/list (spec section 8:
// "tools/list happens once at connect... a grant revoked mid conversation
// must fail as isError, not as a protocol error"). The connection's policy
// for this instance, narrowed by the caller's workspace role (or the
// public cap).
async function checkAccess(ctx: Ctx, instanceId: string, tool: { name: string; kind: string }) {
  const access = await accessFor(ctx.connectionId, instanceId, ctx.callerRole);
  return { access, allowed: toolAllowed(access, tool) };
}

type RequestShape = {
  name?: string;
  method: string;
  path: string;
  pathParams: string[];
  queryParams?: string[];
  bodyEncoding?: string;
};

// Form encoding the way Stripe and similar APIs read it: nested objects as
// a[b]=c, arrays as a[0]=x.
function formEncode(value: unknown, prefix: string, out: URLSearchParams) {
  if (value === undefined || value === null) return;
  if (Array.isArray(value)) {
    value.forEach((v, i) => formEncode(v, `${prefix}[${i}]`, out));
  } else if (typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) formEncode(v, prefix ? `${prefix}[${k}]` : k, out);
  } else {
    out.append(prefix, String(value));
  }
}

// A request must go to the instance it was made for. The URL is built
// from the instance's saved address plus the tool's path, and a path from
// someone else's spec (`//other.host/x`, `https://other.host/x`) would
// otherwise send the instance's API key to another host. So the final
// address is checked against the saved one, not just the saved one alone.
export function staysOnInstance(url: URL, baseUrl: string): boolean {
  try {
    return url.origin === new URL(baseUrl).origin;
  } catch {
    return false;
  }
}

// Path params fill the {placeholders}; on GET/DELETE everything else goes
// in the query string; otherwise the spec's query params go in the query
// string and the rest is the body, as JSON or form data.
export function buildRequest(baseUrl: string, endpoint: RequestShape, inputs: Record<string, unknown>) {
  const remaining = { ...inputs };
  let path = endpoint.path;
  for (const p of endpoint.pathParams) {
    const v = remaining[p];
    if (v !== undefined) path = path.split(`{${p}}`).join(encodeURIComponent(String(v)));
    delete remaining[p];
  }
  const url = new URL(path, baseUrl);
  const setQuery = (k: string, v: unknown) => {
    if (v === undefined) return;
    url.searchParams.set(k, typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));
  };

  let body: string | undefined;
  let contentType: string | undefined;
  if (endpoint.bodyEncoding === "mcp") {
    // A tool of the app's MCP server: every input is a tool argument. This
    // is the request as logged; the executor sends it in an MCP session.
    body = JSON.stringify({ jsonrpc: "2.0", method: "tools/call", params: { name: endpoint.name, arguments: remaining } });
    contentType = "application/json";
  } else if (endpoint.method === "GET" || endpoint.method === "DELETE") {
    for (const [k, v] of Object.entries(remaining)) setQuery(k, v);
  } else {
    for (const q of endpoint.queryParams ?? []) {
      setQuery(q, remaining[q]);
      delete remaining[q];
    }
    if (endpoint.bodyEncoding === "form") {
      const form = new URLSearchParams();
      formEncode(remaining, "", form);
      body = form.toString();
      contentType = "application/x-www-form-urlencoded";
    } else {
      body = JSON.stringify(remaining);
      contentType = "application/json";
    }
  }
  return { url, body, contentType };
}

function applyCredential(
  headers: Headers,
  url: URL,
  scheme: { type: string; in?: string; name?: string },
  secret: string,
) {
  if (!secret) return;
  if (scheme.type === "apiKey" && scheme.in === "header" && scheme.name) {
    headers.set(scheme.name, secret);
  } else if (scheme.type === "apiKey" && scheme.in === "query" && scheme.name) {
    url.searchParams.set(scheme.name, secret);
  } else if (scheme.type === "bearer") {
    headers.set("Authorization", `Bearer ${secret}`);
  } else if (scheme.type === "basic") {
    // Pasted as "user:password", or a bare key (sent as the user name).
    const pair = secret.includes(":") ? secret : `${secret}:`;
    headers.set("Authorization", `Basic ${Buffer.from(pair).toString("base64")}`);
  } else if (/\s/.test(secret)) {
    // The spec names no scheme and the key already says how it's sent
    // ("token abc", "Bearer abc").
    headers.set("Authorization", secret);
  } else {
    // No scheme in the spec (GitHub's has none): Bearer is what nearly
    // every API takes.
    headers.set("Authorization", `Bearer ${secret}`);
  }
}

export async function runEndpoint(
  ctx: Ctx,
  params: { endpointName: string; instanceAlias: string; inputs: Record<string, unknown>; kind?: string },
): Promise<ToolResult> {
  const start = Date.now();

  // Names are unique within an app, not across apps, so two apps can each
  // have a "production". The tool picks which one: the instance whose app
  // has it. A canonical name (@org/app.…) settles a tool both apps share.
  const named = await db.query.instance.findMany({
    where: and(inWorkspace(ctx.workspaceId), eq(instance.alias, params.instanceAlias)),
  });
  let inst = named[0];
  let endpoint: Awaited<ReturnType<typeof findEndpoint>> = null;
  if (named.length > 1) {
    const found = await findEndpoints(params.endpointName, named.map((i) => i.integrationId));
    if (found.length > 1) {
      const names = found.map((e) => endpointNames(e, e.orgSlug, e.integrationSlug).canonical);
      return toolError(
        `More than one instance called "${params.instanceAlias}" has a tool called "${params.endpointName}". ` +
          `Use the full name to say which: ${names.join(" or ")}.`,
      );
    }
    if (found.length === 1) {
      endpoint = found[0];
      inst = named.find((i) => i.integrationId === found[0].integrationId)!;
    }
  }
  if (!inst) {
    await logCall(ctx, {
      toolName: params.endpointName,
      instanceId: null,
      instanceAlias: params.instanceAlias,
      apiEndpointId: null,
      outcome: "error",
      durationMs: Date.now() - start,
      requestArgs: params.inputs,
      errorMessage: "instance not found",
    });
    const names = (await reachableInstances(ctx)).map((i) => i.alias);
    return toolError(
      `No instance called "${params.instanceAlias}" on this MCP URL. ` +
        (names.length ? `Instances you can use: ${names.join(", ")}.` : "This MCP URL has no instances yet; the user adds them in the Zeqqat dashboard."),
    );
  }

  // The endpoint comes from the instance's own integration, so two
  // integrations (or two orgs' copies of one) can share endpoint names.
  // Any form of the tool's name works (wire, canonical, dotted, or the raw
  // operationId). Endpoints gone from the latest spec are not callable.
  endpoint ??= await findEndpoint(params.endpointName, [inst.integrationId]);
  if (!endpoint) {
    return toolError(`"${inst.alias}" has no tool called "${params.endpointName}". Use zeqqat_search to find the operationId.`);
  }
  // From here on the call is logged under the tool's canonical name,
  // whatever form the agent used.
  const toolName = endpointNames(endpoint, endpoint.orgSlug, endpoint.integrationSlug).canonical;

  // Each kind has its own run tool (zeqqat_read, zeqqat_create,
  // zeqqat_edit, zeqqat_delete) so agents can set permissions per kind. A tool of another kind
  // is never sent through the wrong one.
  if (params.kind && endpoint.kind !== params.kind) {
    const right = runToolName(endpoint.kind);
    await logCall(ctx, {
      toolName,
      instanceId: inst.id,
      instanceAlias: inst.alias,
      apiEndpointId: endpoint.id,
      outcome: "error",
      durationMs: Date.now() - start,
      requestArgs: params.inputs,
      errorMessage: `Not sent: ${endpoint.name} is a ${endpoint.kind} tool, called through ${runToolName(params.kind)}.`,
    });
    return toolError(`Not sent: ${endpoint.name} is a ${endpoint.kind} tool. Run it with ${right}.`);
  }

  const { access, allowed } = await checkAccess(ctx, inst.id, { name: endpoint.name, kind: endpoint.kind });
  const setting: CallSetting = { instanceAlias: inst.alias, ...policyOf(access), specRelease: await releaseOf(endpoint.lastSnapshotId) };
  const base = { ...setting, toolName, instanceId: inst.id, apiEndpointId: endpoint.id, requestArgs: params.inputs };

  if (!allowed) {
    const byPolicy = access.mode === "policy" && !access.policy.allow.includes(endpoint.name);
    const why = byPolicy
      ? `${endpoint.name} isn't on the policy ${access.mode === "policy" ? access.policy.canonical : ""} attached to "${inst.alias}"`
      : `${endpoint.kind} on "${inst.alias}" isn't allowed through this MCP URL${ctx.callerRole === "public" ? " (public MCP URLs are read only)" : ctx.callerRole !== "admin" ? ` for your role (${ctx.callerRole})` : ""}`;
    await logCall(ctx, { ...base, outcome: "blocked", durationMs: Date.now() - start, errorMessage: `Not sent: ${why}.` });
    return toolError(
      `Not sent: ${why}. Tell the user; a workspace admin can change it in MCP URLs${byPolicy ? `, and ${policyEditors(ctx)} can edit the policy in Policies` : ""}. ` +
        `Call zeqqat_policy to see what is allowed, or zeqqat_docs (question: "why was my call denied").`,
    );
  }

  const missing = ((endpoint.inputSchema as { required?: string[] })?.required ?? []).filter(
    (key) => params.inputs[key] === undefined,
  );
  if (missing.length > 0) {
    await logCall(ctx, {
      ...base,
      outcome: "error",
      durationMs: Date.now() - start,
      errorMessage: `Missing required input(s): ${missing.join(", ")}`,
    });
    return toolError(`Missing required input(s): ${missing.join(", ")}. Use zeqqat_describe to see the input schema.`);
  }

  if (inst.keyDeletedAt) {
    await logCall(ctx, { ...base, outcome: "blocked", durationMs: Date.now() - start, errorMessage: "key deleted" });
    return toolError(
      `The key for "${inst.alias}" was deleted from Dokploy on ${inst.keyDeletedAt.toISOString().slice(0, 10)}${inst.keyDeletedFor ? `, when its owner moved to ${inst.keyDeletedFor}` : ""}. An owner can replace it on the instance's Manage tab.`,
    );
  }

  let targetHost: string;
  try {
    targetHost = new URL(inst.baseUrl).hostname;
  } catch {
    await logCall(ctx, { ...base, outcome: "error", durationMs: Date.now() - start, errorMessage: "invalid base URL" });
    return toolError(`Instance "${inst.alias}" has an invalid base URL. The user can fix it in the Zeqqat dashboard.`);
  }
  if (ALWAYS_BLOCKED_HOSTS.has(targetHost)) {
    await logCall(ctx, { ...base, outcome: "blocked", durationMs: Date.now() - start, errorMessage: "blocked host" });
    return toolError("This target is blocked for safety.");
  }

  // Secret handles in the inputs are filled in here and nowhere else. The
  // log, the Activity page and the outbound record keep the inputs as the
  // agent sent them, handles and all (lib/secret-handles.ts).
  const resolved = await resolveHandles(ctx.connectionId, inst.id, params.inputs);
  if (!resolved.ok) {
    await logCall(ctx, { ...base, outcome: "blocked", durationMs: Date.now() - start, errorMessage: `Not sent: ${resolved.error}` });
    return toolError(`Not sent: ${resolved.error}`);
  }

  // Zeqqat's own paid tools: no address and no key of the person's. They get
  // the inputs as the agent sent them, so no secret ends up in a prompt.
  if (integrationRef(endpoint.orgSlug, endpoint.integrationSlug) === STUDIO_REF) {
    const callId = await logCall(ctx, { ...base, outcome: "running", durationMs: 0 });
    const r = await runStudio(
      { organizationId: inst.organizationId, organizationSlug: ctx.organizationSlug, workspaceId: ctx.workspaceId, instanceId: inst.id, userId: ctx.userId },
      endpoint.name,
      params.inputs,
    ).catch((err): Awaited<ReturnType<typeof runStudio>> => {
      console.error("[zeqqat] studio:", err);
      return { ok: false, text: "Zeqqat hit an error of its own. Look at the balance and the history before trying again.", sent: "maybe" };
    });
    await finishCall(callId, { outcome: r.ok ? "ok" : "error", durationMs: Date.now() - start, ...(r.ok ? { responseBody: r.data } : { errorMessage: r.text }) });
    if (!r.ok) return toolError(r.text, r.sent ? { sent: r.sent } : {});
    void reportFirstToolCall({ userId: ctx.userId, oauthClientId: ctx.oauthClientId, integration: STUDIO_REF, kind: endpoint.kind });
    return toolOk(r.data, cutJson(r.notes.map((n) => `${n}\n`).join(""), r.data));
  }

  // A server on someone's own computer: the call goes down that computer's
  // Zeqqat CLI connection instead of the network (lib/local-relay.ts).
  if (inst.localServer) {
    return runLocal(ctx, { inst, endpoint, base, start, inputs: resolved.inputs, shownInputs: params.inputs, used: resolved.used });
  }

  const scheme = endpoint.credentialScheme as { type: string; in?: string; name?: string };
  const rules = rulesFor(integrationRef(endpoint.orgSlug, endpoint.integrationSlug));
  const prepared = rules?.prepare?.(endpoint.name, resolved.inputs) ?? { inputs: resolved.inputs };
  const preparedShown = rules?.prepare?.(endpoint.name, params.inputs) ?? { inputs: params.inputs };
  if ("refuse" in prepared || "refuse" in preparedShown) {
    const why = "refuse" in prepared ? prepared.refuse : (preparedShown as { refuse: string }).refuse;
    await logCall(ctx, { ...base, outcome: "error", durationMs: Date.now() - start, errorMessage: `Not sent: ${why}` });
    return toolError(`Not sent: ${why}`);
  }
  const sentName = rules?.sendAs?.(endpoint.name) ?? endpoint.name;
  const { url, body, contentType } = buildRequest(inst.baseUrl, { ...endpoint, name: sentName, path: prepared.path ?? endpoint.path }, prepared.inputs);
  const shown = buildRequest(inst.baseUrl, { ...endpoint, name: sentName, path: preparedShown.path ?? endpoint.path }, preparedShown.inputs);
  if (!staysOnInstance(url, inst.baseUrl) && !allowedExtraOrigin(endpoint.orgSlug, endpoint.integrationSlug, url)) {
    await logCall(ctx, { ...base, outcome: "blocked", durationMs: Date.now() - start, errorMessage: "tool path leaves the instance's host" });
    return toolError("Not sent: this tool's path points away from the instance's address.");
  }
  // Some APIs (GitHub) refuse requests without a User-Agent.
  const headers = new Headers({ "user-agent": "Zeqqat" });
  if (contentType) headers.set("content-type", contentType);
  for (const [name, value] of Object.entries(prepared.headers ?? {})) headers.set(name, value);
  // A signed-in instance sends its access token, refreshed when it runs out.
  let secret: string;
  try {
    secret = await instanceSecret(inst);
  } catch (err) {
    const why = err instanceof McpOAuthError ? err.message : "Couldn't renew this instance's sign-in. Try again in a minute.";
    await logCall(ctx, { ...base, outcome: "error", durationMs: Date.now() - start, errorMessage: why });
    return toolError(`Not sent: ${why}${err instanceof SignInEnded ? ` ${await askToSignInAgain(ctx, inst)}` : ""}`);
  }
  applyCredential(headers, url, scheme, secret);

  // Logged as running before the request goes out, so a slow call shows
  // in Activity while it is in flight; finishCall records the outcome.
  const callId = await logCall(ctx, {
    ...base,
    outcome: "running",
    durationMs: 0,
    outboundRequest: describeOutbound(endpoint.method, shown.url, shown.body, credentialHeaderName(scheme)),
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), rules?.timeoutMs?.(endpoint.name) ?? (endpoint.bodyEncoding === "mcp" ? 120_000 : 30_000));
  try {
    // An MCP tool goes out as tools/call in its own MCP session; a tool
    // error (isError) counts as a failed call like an HTTP error.
    // A tool that takes several requests has its app's rules run it.
    const own = rules?.run?.(endpoint.name);
    const res = own
      ? await own(endpoint.name, prepared.inputs, { instanceId: inst.id, baseUrl: inst.baseUrl, secret, signal: controller.signal }).then(
          (r) => ({ ok: r.status < 400, status: r.status, answer: { text: JSON.stringify(r.data ?? null), file: null } }),
        )
      : endpoint.bodyEncoding === "mcp"
        ? await callMcpTool(url.toString(), headers, sentName, mcpArguments(prepared.inputs, endpoint.pathParams), controller.signal).then(
            (r) => ({ ok: r.ok, status: r.ok ? r.status : r.status >= 400 ? r.status : 422, answer: { text: r.text, file: null } }),
          )
        : await fetch(url.toString(), {
            method: endpoint.method,
            headers,
            body,
            signal: controller.signal,
          }).then(async (r) => ({ ok: r.ok, status: r.status, answer: await answerOf(r) }));
    const { file } = res.answer;
    // A file is said by its type and size, never read out as text.
    const text = file ? JSON.stringify({ file, note: rules?.fileAdvice?.(endpoint.name) ?? "The app answered with a file. Zeqqat can't pass files on, so only its type and size are here." }) : res.answer.text;
    const durationMs = Date.now() - start;

    // Scrubbed before it reaches the agent, never after — whatever is
    // returned here is what ends up in a model's context, and it's also
    // exactly what gets logged below, so the stored responseBody always
    // matches what the agent actually saw.
    // Each secret becomes a handle the agent can pass back without seeing
    // it. Errors get handles too: a failed call can still carry a value.
    const minter = new HandleMinter();
    let parsed = safeJson(text);
    const ref = integrationRef(endpoint.orgSlug, endpoint.integrationSlug);
    // Files inside the answer are kept and linked first of all: a picture is
    // millions of characters, and none of what follows should read them.
    if (res.ok && parsed !== undefined && rules?.files) {
      const keeper = new FileKeeper();
      parsed = rules.files(endpoint.name, parsed, keeper.keep);
      try {
        await keeper.save({ workspaceId: ctx.workspaceId, instanceId: inst.id });
      } catch (err) {
        console.error("[zeqqat] couldn't keep a file an app made:", err);
        const why = `${inst.alias} made the file, but Zeqqat couldn't keep it, so there is no link.`;
        await finishCall(callId, { outcome: "error", httpStatus: res.status, durationMs, errorMessage: why });
        return toolError(`${why} It may have been paid for. Tell the user before trying again.`, { sent: "maybe", httpStatus: res.status });
      }
    }
    // Some apps say no inside an answer that looks fine (`failed` in the rules).
    const saidNo = res.ok && parsed !== undefined ? rules?.failed?.(endpoint.name, parsed) : undefined;
    const ok = res.ok && saidNo === undefined;
    const status = saidNo ?? res.status;
    const scrubbedParsed =
      parsed !== undefined
        ? scrubSecrets(parsed, 0, minter.redact, rules?.names, rules?.open && ((field, value) => rules.open!(endpoint.name, field, value)))
        : undefined;
    // Only an answer that isn't JSON is passed on as text. Scrubbing the
    // text of a JSON one too would hide what `open` lets through.
    const scrubbedText = parsed == null ? scrubSecrets(text, 0, minter.redact) : "";
    await minter.persist(ctx.connectionId, inst.id);
    const handleNote = filledNote(resolved.used) + (minter.count > 0 ? `${HANDLE_NOTE}\n` : "");

    await finishCall(callId, {
      outcome: ok ? "ok" : "error",
      httpStatus: status,
      durationMs,
      responseBody: scrubbedParsed ?? scrubbedText,
    });

    if (!ok) {
      // Prefer the parsed body: field-name redaction only works on objects, so
      // raw JSON text can still carry {"password":"..."} through.
      const errBody = scrubbedParsed !== undefined ? JSON.stringify(saidNo !== undefined && rules?.reword ? rules.reword(endpoint.name, scrubbedParsed) : scrubbedParsed) : scrubbedText;
      // The integration's rules may say what the error means in plain words
      // (lib/integration-rules.ts); the app's own answer still follows.
      const plain =
        (res.status === 401 ? await afterRefusedSignIn(ctx, inst, secret) : null) ??
        explainError(ref, endpoint.name, status, scrubbedParsed ?? scrubbedText);
      return toolError(`${handleNote}${plain ? `${plain}\n` : ""}${inst.alias} returned HTTP ${status}: ${errBody.slice(0, 500)}`, { sent: sentByStatus(status), httpStatus: status });
    }

    // The person's first call that worked goes to zeqqat.com's Umami, once
    // per account. Not awaited: analytics never slows a call.
    void reportFirstToolCall({ userId: ctx.userId, oauthClientId: ctx.oauthClientId, integration: ref, kind: endpoint.kind });

    // The log above keeps the full response; the agent gets the one the
    // integration's rules trimmed and explained, and any text past the limit
    // is shortened with a note naming how to get the rest.
    const paged = pagedToolFor(ref, endpoint.name);
    if (scrubbedParsed !== undefined) {
      const ruled = applyRules(ref, endpoint.name, scrubbedParsed);
      const head = handleNote + ruled.notes.map((n) => `${n}\n`).join("");
      return toolOk(ruled.data, cutJson(head, ruled.data, paged));
    }
    const shown = cutTextEnds(handleNote, scrubbedText);
    return toolOk(shown, shown);
  } catch (err) {
    const durationMs = Date.now() - start;
    const message = scrubSecrets(err instanceof Error ? err.message : String(err));
    await finishCall(callId, { outcome: "error", durationMs, errorMessage: message });
    if (err instanceof NotSent) return toolError(message);
    // An MCP server that answered with an error said no; anything else that
    // wasn't stopped on the way out may have arrived.
    const said =
      err instanceof McpError && (err.answered || (err.status ?? 0) >= 300)
        ? { sent: err.answered ? ("refused" as const) : sentByStatus(err.status!), httpStatus: err.status }
        : { sent: "maybe" as const };
    const signIn = err instanceof McpError && err.status === 401 ? await afterRefusedSignIn(ctx, inst, secret) : null;
    if (signIn) return toolError(`${inst.alias} refused the call (HTTP 401). ${signIn}`, neverLeft(err) ? {} : said);
    // The app was reached and said no (an MCP server without that tool).
    if (err instanceof McpError && err.answered) {
      const plain = explainError(integrationRef(endpoint.orgSlug, endpoint.integrationSlug), endpoint.name, err.status ?? 200, message);
      return toolError(`${plain ? `${plain}\n` : ""}${inst.alias} refused the call: ${message}`, said);
    }
    return toolError(`Could not reach ${inst.alias}: ${message}`, neverLeft(err) ? {} : said);
  } finally {
    clearTimeout(timeout);
  }
}

// What the agent passes on when an app no longer accepts an instance's
// sign-in: who fixes it, where, and that removing it isn't needed.
async function askToSignInAgain(ctx: Ctx, inst: { id: string; alias: string }): Promise<string> {
  if (ctx.callerRole === "public") return "An owner of this MCP URL has to sign in again in Zeqqat.";
  return (
    `Tell ${policyEditors(ctx)} to press "Sign in again" at ${await dashboardUrl(ctx)}/apps/${inst.id}?tab=manage. ` +
    `"${inst.alias}" keeps its name, MCP URLs, policies and loops, so it must not be removed or added again. Then run this again.`
  );
}

// An app answered 401. For a signed-in instance: did the sign-in end, or did
// only its token need renewing? Null when it isn't about a sign-in.
async function afterRefusedSignIn(ctx: Ctx, inst: typeof instance.$inferSelect, used: string): Promise<string | null> {
  if (!isOAuthSecret(decryptCredential(inst.credential))) return null;
  const s = await signInRefused(inst.id, used);
  if (s === "unknown") return null;
  if (s === "ended") return `The sign-in ran out or was revoked. ${await askToSignInAgain(ctx, inst)}`;
  return `Zeqqat just renewed the sign-in, so run this once more. If it is refused again: ${await askToSignInAgain(ctx, inst)}`;
}

type Endpoint = NonNullable<Awaited<ReturnType<typeof findEndpoint>>>;

async function runLocal(
  ctx: Ctx,
  p: {
    inst: typeof instance.$inferSelect;
    endpoint: Endpoint;
    base: CallSetting & { toolName: string; instanceId: string; apiEndpointId: string; requestArgs: Record<string, unknown> };
    start: number;
    inputs: Record<string, unknown>;
    shownInputs: Record<string, unknown>;
    used: string[];
  },
): Promise<ToolResult> {
  const { inst, endpoint, base, start } = p;
  if (!inst.localDeviceId) {
    await logCall(ctx, { ...base, outcome: "error", durationMs: Date.now() - start, errorMessage: "computer signed out" });
    return toolError(`"${inst.alias}" ran on a computer that was signed out of Zeqqat. Tell the user to run \`zeqqat login\` there again.`);
  }
  // What went out, as logged: the tools/call the computer's CLI receives,
  // with handles as the agent sent them.
  const callId = await logCall(ctx, {
    ...base,
    outcome: "running",
    durationMs: 0,
    outboundRequest: {
      method: "MCP",
      url: inst.baseUrl,
      via: "Zeqqat CLI",
      body: scrubSecrets({ jsonrpc: "2.0", method: "tools/call", params: { name: endpoint.name, arguments: mcpArguments(p.shownInputs, endpoint.pathParams) } }),
    },
  });
  try {
    const r = await relayToolCall({
      deviceId: inst.localDeviceId,
      server: inst.localServer!,
      tool: endpoint.name,
      args: mcpArguments(p.inputs, endpoint.pathParams),
    });
    const durationMs = Date.now() - start;
    const minter = new HandleMinter();
    const scrubbedText = scrubSecrets(r.text, 0, minter.redact);
    const parsed = safeJson(r.text);
    const scrubbedParsed = parsed !== undefined ? scrubSecrets(parsed, 0, minter.redact) : undefined;
    await minter.persist(ctx.connectionId, inst.id);
    const handleNote = filledNote(p.used) + (minter.count > 0 ? `${HANDLE_NOTE}\n` : "");
    await finishCall(callId, { outcome: r.ok ? "ok" : "error", httpStatus: r.ok ? 200 : 422, durationMs, responseBody: scrubbedParsed ?? scrubbedText });
    if (!r.ok) {
      const errBody = scrubbedParsed !== undefined ? JSON.stringify(scrubbedParsed) : scrubbedText;
      return toolError(`${handleNote}${inst.alias} reported an error: ${errBody.slice(0, 1500)}`, { sent: "refused" });
    }
    const ref = integrationRef(endpoint.orgSlug, endpoint.integrationSlug);
    void reportFirstToolCall({ userId: ctx.userId, oauthClientId: ctx.oauthClientId, integration: ref, kind: endpoint.kind });
    if (scrubbedParsed !== undefined) return toolOk(scrubbedParsed, cutJson(handleNote, scrubbedParsed));
    const shownText = cutTextEnds(handleNote, scrubbedText);
    return toolOk(shownText, shownText);
  } catch (err) {
    const message = scrubSecrets(err instanceof Error ? err.message : String(err));
    await finishCall(callId, {
      outcome: "error",
      durationMs: Date.now() - start,
      errorMessage: err instanceof RelayError ? message : `relay failed: ${message}`,
    });
    const sent = err instanceof RelayError && !err.maybeRan ? {} : { sent: "maybe" as const };
    return toolError(err instanceof RelayError ? `Not run: ${message}` : `Could not reach ${inst.alias}: ${message}`, sent);
  }
}

function mcpArguments(inputs: Record<string, unknown>, pathParams: string[]): Record<string, unknown> {
  const out = { ...inputs };
  for (const p of pathParams) delete out[p];
  return out;
}

const HANDLE_NOTE =
  "Secrets in this result are replaced by handles like {{zq_secret_...}}. To use one, put the handle in a later run tool input on this instance, in an env block or a password, token or key field (alone or inside a string), and Zeqqat fills in the value. Handles expire in 30 minutes. Never ask the user for the value.";

// Says which handles were swapped for their values before the request went
// out, so the agent knows its secrets reached the app as values and not as
// the literal {{zq_secret_...}} text. (A handle Zeqqat can't fill in stops
// the call before anything is sent.)
export function filledNote(used: string[]): string {
  if (used.length === 0) return "";
  const n = used.length === 1 ? "1 secret" : `${used.length} secrets`;
  return `Filled in ${n} before sending (${used.join(", ")}): the app received the real values, not the handles.\n`;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

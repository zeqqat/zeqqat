// Zeqqat's custom logic for Treg (@zeqqat/treg). The engine that runs it is
// lib/integration-rules.ts.
//
// Treg runs everything through one tool, call: a search paid from the
// balance, a post on an account the user connected to Treg, a deleted video.
//
// - prepare: call runs lookups and things that make something new. What
//   changes or sends goes through call_edit and what deletes through
//   call_delete, so an MCP URL with edits or deletes off can't reach it. An
//   endpoint's id says which it is; for the team's own tools, whose paths
//   can do anything, the method does.
// - sendAs: Treg knows all three as call.
// - failed: Treg answers a refused or failed call like one that worked, with
//   the error inside.
// - keyCheck: Treg lists its tools for any key, so a wrong one shows only
//   when a tool runs.
// - open: its catalog holds no secrets.
// - explain: how to read the rest of a long answer, and what to do about a
//   file, which Zeqqat can't pass on.

import type { IntegrationRules, Prepared } from "../../lib/integration-rules";
import { MAX_TEXT_CHARS } from "../../lib/trim";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

export type CallKind = "create" | "edit" | "delete";

// Ids look like youtube.youtube-videos-delete or slack.slack.message.send, so
// these are whole words between . / _ - and :. On 2026-12-28 every one of the
// 90 DELETE endpoints in Treg's public catalog has a DELETES word, and each
// of the 65 PUT and PATCH ones an EDITS or DELETES word.
const START = "(?:^|[./_:-])";
const END = "(?=$|[./_:-])";
const DELETES = new RegExp(`${START}(?:delete\\w*|destroy|remove|purge|terminate|revoke|wipe|unfollow|unlike|unpin|unrepost|unmute)${END}|[./_:-]release$`, "i");
const EDITS = new RegExp(
  `${START}(?:update(?!s${END})\\w*|patch|set|setmoderationstatus|unset|upsert|rename|replace|archive|undelete|send|reply|hide|publish|pause|resume|cancel|revert|(?<!url-)transfer|move|combine|complete|accept|decline|reauthorize|regenerate|transition|acknowledge\\w*|finalize|submit|markasspam|sites-add|credit\\.add|validate-webhooks)${END}`,
  "i",
);
// "fetch-comment-reply" reads replies, it doesn't send one. Looked for after
// the provider's name, which may be google-search-console.
const READS = new RegExp(`${START}(?:get|fetch|search|list|generate|open|status)${END}`, "i");

function decoded(id: string): string {
  let s = id;
  for (let i = 0; i < 4; i++) {
    try {
      const next = decodeURIComponent(s);
      if (next === s) break;
      s = next;
    } catch {
      break; // not encoded; as it is
    }
  }
  return s;
}

// A method in the inputs, or in a header some APIs take it from.
function methodOf(inputs: Obj): string | undefined {
  for (const [name, value] of Object.entries(obj(inputs.headers))) {
    if (/^x-(http-)?method(-override)?$/i.test(name)) return String(value).trim().toUpperCase();
  }
  return typeof inputs.method === "string" ? inputs.method.trim().toUpperCase() : undefined;
}

// Endpoints that delete when told to in their inputs: Diffbot's crawl-manage
// (delete=1), X's stream rules ({ delete: { ids } }).
const asksToDelete = (inputs: Obj) =>
  [inputs.params, inputs.query, inputs.body, inputs.form].flat().some((v) => {
    const d = obj(v).delete;
    return Boolean(d) && !/^(0|false|no)$/i.test(String(d));
  });

export function callKind(inputs: Obj): CallKind {
  const id = decoded(String(inputs.endpoint_id ?? "")).trim();
  const path = id.split(/[?#]/)[0];
  const method = methodOf(inputs);
  if (method === "DELETE" || DELETES.test(path) || asksToDelete(inputs) || /[?&]delete=(?!0|false|no)/i.test(id)) return "delete";
  if (method === "PUT" || method === "PATCH") return "edit";
  // The team's own tool: <name>/<path>. Treg sends a GET unless there is a
  // method or a body.
  if (path.includes("/")) {
    const sends = method ? !/^(GET|HEAD|OPTIONS)$/.test(method) : [inputs.body, inputs.form, inputs.uploads].some((v) => v !== undefined);
    return sends || EDITS.test(path) ? "edit" : "create";
  }
  return EDITS.test(path) && !READS.test(path.replace(/^[^.]*/, "")) ? "edit" : "create";
}

const TOOL: Record<CallKind, string> = { create: "call", edit: "call_edit", delete: "call_delete" };

function prepare(tool: string, inputs: Obj): Prepared {
  const kind = callKind(inputs);
  if ((tool === "call" && kind !== "create") || (tool === "call_edit" && kind === "delete")) {
    const why = kind === "delete" ? "deletes something or gives it up for good" : "changes something or sends a message";
    return { refuse: `${String(inputs.endpoint_id)} ${why}. Run it with ${TOOL[kind]} and the same inputs${kind === "delete" ? ", once the user has said yes" : ""}.` };
  }
  return { inputs };
}

const CALLS = /^call(_edit|_delete)?$/;

// The HTTP status that says how it failed, or undefined when it worked.
function failed(tool: string, data: unknown): number | undefined {
  const d = obj(data);
  // A lookup that found nobody may come as a 404: an answer, not a failure.
  if (d.result_state === "empty") return undefined;
  // A check that worked, of a job that may have failed.
  if (tool === "task_status" && d.state && d.state !== "error") return undefined;
  const status = typeof d.status === "number" ? d.status : 0;
  if (status >= 400) return status;
  if (d.error || d.upstream_failed) return 422;
  // A refused key or feedback comes with only a detail.
  if (tool !== "catalog_get" && d.detail && !d.status) return 422;
  return undefined;
}

// Treg fills every field it has nothing for with null.
function reword(_tool: string, data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null));
}

function explain(tool: string, data: unknown): string[] {
  const d = obj(data);
  const notes: string[] = [];
  const text = JSON.stringify(data) ?? "";
  if (CALLS.test(tool) && obj(d.body).binary === true && !d.downloads) {
    notes.push("The endpoint answered with a file, which can't be passed on here. Use one that answers with a link to its file instead.");
  }
  if (/^catalog_(get|search)$/.test(tool) && text.includes("call_media")) {
    notes.push("call_media isn't available through Zeqqat, because its raw sound can't be passed on. Pick an endpoint that answers with a link to its file.");
  }
  if (text.length > MAX_TEXT_CHARS && (CALLS.test(tool) || tool === "call_result")) {
    const id = d.call_id ?? obj(d.result).call_id;
    const of = typeof id === "string" ? `call_id ${id}, ` : "the call_id, ";
    notes.push(`This answer is too long to show whole. Read all of it, free, with call_result: ${of}offset 0 and max_chars 5000, then each page's next_offset. Or name only the parts you need in its fields.`);
  }
  return notes;
}

function explainError(_tool: string, status: number, body: unknown): string | undefined {
  const b = obj(body);
  const notes: string[] = [];
  if (status === 402) notes.push("Nothing ran: the Treg balance is too low, or the price is above max_cost_usd. The user adds money to the balance on treg.to.");
  for (const more of [b.hint, b.suggestion]) if (typeof more === "string") notes.push(more);
  if (typeof b.call_template === "string") notes.push(`Inputs to try instead: ${b.call_template}`);
  return notes.length ? notes.join("\n") : undefined;
}

export const tregRules: IntegrationRules = {
  prepare: (tool, inputs) => (CALLS.test(tool) ? prepare(tool, inputs) : { inputs }),
  sendAs: (tool) => (CALLS.test(tool) ? "call" : tool),
  failed,
  keyCheck: "balance",
  open: (tool) => tool === "catalog_search" || tool === "catalog_get",
  reword,
  explain,
  explainError,
};

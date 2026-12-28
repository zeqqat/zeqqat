// Zeqqat's custom logic for Monid (@zeqqat/monid). The engine that runs it
// is lib/integration-rules.ts.
//
// Monid is a catalog of thousands of endpoints behind one tool, monid_run:
// the same tool searches posts, buys a phone number and deletes an inbox.
//
// - prepare: endpoints that delete go through monid_run_delete, which counts
//   as a delete tool, so an MCP URL with deletes off can't reach them. Every
//   other endpoint runs with monid_run and nothing in its way.
// - sendAs: Monid knows both as monid_run.
// - open, names: its catalog holds no secrets, and `key` names an input.
// - explain: how to read the rest of a result too long to show at once.

import type { IntegrationRules, Prepared } from "../../lib/integration-rules";
import { MAX_TEXT_CHARS } from "../../lib/trim";

// On 2026-12-28 every endpoint Monid marks "deletes" (16) had a part of its
// path that is or starts with one of these: /videos/delete,
// /release-inboxes/{id}, /monitors/{monitorId}/release.
const DELETES = /(^|\/)(delete|release|destroy|purge|terminate)([/_-]|$)/i;

export function deletes(endpoint: unknown): boolean {
  if (typeof endpoint !== "string") return false;
  let path = endpoint;
  try {
    path = decodeURIComponent(endpoint);
  } catch {
    // not encoded; as it is
  }
  return DELETES.test(path.trim().split(/[?#]/)[0]);
}

function prepare(tool: string, inputs: Record<string, unknown>): Prepared {
  if (tool === "monid_run" && deletes(inputs.endpoint)) {
    return { refuse: `${String(inputs.endpoint)} deletes something or gives it up for good. Run it with monid_run_delete and the same inputs, once the user has said yes.` };
  }
  return { inputs };
}

function explain(tool: string, data: unknown): string[] {
  if (!/^monid_(run|run_delete|get_run)$/.test(tool) || JSON.stringify(data).length <= MAX_TEXT_CHARS) return [];
  const id = (data as { runId?: unknown } | null)?.runId;
  if (typeof id !== "string") return [];
  return [
    `This result is too long to show whole. Read all of it, free, with monid_get_run: runId ${id}, outputOffset 0 and outputMaxBytes 5000, then each nextOutputOffset. Or outputDelivery "link" for a download link.`,
  ];
}

export const monidRules: IntegrationRules = {
  prepare,
  sendAs: (tool) => (tool === "monid_run_delete" ? "monid_run" : tool),
  names: ["key"],
  open: (tool) => tool === "monid_discover" || tool === "monid_inspect",
  explain,
};

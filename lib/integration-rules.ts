// Zeqqat's own knowledge of one integration's API: the fixes it applies
// between the agent and that app so the agent gets more value from it.
//
// Each integration that needs any keeps them in one file next to its
// catalog, `catalog/<slug>/rules.ts`, so anyone can open that file and see
// every bit of custom logic Zeqqat has for that app. This file is the
// engine: it knows nothing about any app, only how to run the rules an
// integration has. An integration with no rules file passes through as is.
//
// Rules change what the agent reads; the call log keeps the app's full,
// untrimmed response. The one that changes what is sent is `prepare`.

import { dokployRules } from "../catalog/dokploy/rules";
import { githubRules } from "../catalog/github/rules";
import { googleAnalyticsRules } from "../catalog/google_analytics/rules";
import { monidRules } from "../catalog/monid/rules";
import { openrouterRules } from "../catalog/openrouter/rules";
import { openshipRules } from "../catalog/openship/rules";
import { searchConsoleRules } from "../catalog/search_console/rules";
import { tregRules } from "../catalog/treg/rules";
import { umamiRules } from "../catalog/umami/rules";
import { vercelAiGatewayRules } from "../catalog/vercel_ai_gateway/rules";
import { youtubeRules } from "../catalog/youtube/rules";
import type { KeepFile } from "./made-files";

export type Trimmed = { data: unknown; notes: string[] };

// What goes out for a call: the inputs, and where the app needs them, its own
// path and extra headers. `refuse` stops the call and says why.
export type Prepared = { inputs: Record<string, unknown>; path?: string; headers?: Record<string, string> } | { refuse: string };

// For a tool that takes more than one request to the app (YouTube's upload
// starts at a link). It gets what the request would have carried.
export type RunCall = { instanceId: string; baseUrl: string; secret: string; signal: AbortSignal };
export type Ran = { status: number; data: unknown };

export type IntegrationRules = {
  // Changes a call right before it goes out: into the request the app expects,
  // for tools Zeqqat shaped itself, or away from a default whose answer an
  // agent can't use (a sound as raw bytes when a link can be asked for). The
  // call's page shows what was really sent.
  prepare?: (tool: string, inputs: Record<string, unknown>) => Prepared;
  // Runs a tool itself, in place of the one request the executor would send.
  // Everything around it stays the executor's: policy, log, scrubbing, errors.
  run?: (tool: string) => ((tool: string, inputs: Record<string, unknown>, call: RunCall) => Promise<Ran>) | undefined;
  // The name the app's MCP server knows a tool by, where Zeqqat offers one of
  // its tools as two (Monid's monid_run_delete is its monid_run).
  sendAs?: (tool: string) => string;
  // For an app that answers a refused or failed call like one that worked,
  // with the error inside (Treg): the HTTP status that says how it failed, or
  // undefined when it did work. Without it such a call would be logged as
  // done, and a loop would go on as if it were.
  failed?: (tool: string, data: unknown) => number | undefined;
  // A free tool to run once before a key is saved, for an app whose MCP server
  // lists its tools for any key, a wrong one too.
  keyCheck?: string;
  // How long a call may take, for tools that work while the caller waits.
  // Not set: 30 seconds.
  timeoutMs?: (tool: string) => number | undefined;
  // Takes the files an app writes out inside its answer (a picture as base64)
  // and puts a link in their place (lib/made-files.ts). Runs before anything
  // else reads the answer, so neither the log nor the agent gets the file.
  files?: (tool: string, data: unknown, keep: KeepFile) => unknown;
  // What to do instead, when a tool answers with nothing but a file (a video,
  // a sound): those are never passed on.
  fileAdvice?: (tool: string) => string | undefined;
  // Swaps the app's own words for plain ones (e.g. Dokploy's status
  // words), before any trim. Returns the data unchanged when nothing applies.
  reword?: (tool: string, data: unknown) => unknown;
  // Makes a big result smaller. Returns null to leave it as it is. Every
  // trim adds a note saying what it left out and which tool has the rest.
  trim?: (tool: string, data: unknown) => Trimmed | null;
  // Notes to put above a successful result, after any trim (e.g. what the
  // app's status words mean).
  explain?: (tool: string, data: unknown) => string[];
  // The tool that pages through the same list (limit and offset), named in
  // the note when a long result is cut.
  pagedTool?: (tool: string) => string | undefined;
  // Fields this app uses for names, though they go by a word that usually
  // means a secret (a job's `key`), so they aren't hidden (lib/scrub.ts).
  names?: string[];
  // Is this field something else than a secret here, whatever its name or
  // value looks like (a count of tokens, a link to a finished file)?
  open?: (tool: string, field: string, value: unknown) => boolean;
  // Says in plain words what an error from the app means and what to do
  // next. Returns undefined to pass the app's own error on unchanged.
  explainError?: (tool: string, status: number, body: unknown) => string | undefined;
};

// Keyed by the integration's reference (`@org/slug`). Only the official
// copies get rules: someone's own import of the same app is theirs.
const RULES: Record<string, IntegrationRules> = {
  "@zeqqat/dokploy": dokployRules,
  "@zeqqat/umami": umamiRules,
  "@zeqqat/github": githubRules,
  "@zeqqat/monid": monidRules,
  "@zeqqat/treg": tregRules,
  "@zeqqat/openship": openshipRules,
  "@zeqqat/openrouter": openrouterRules,
  "@zeqqat/google_analytics": googleAnalyticsRules,
  "@zeqqat/search_console": searchConsoleRules,
  "@zeqqat/vercel_ai_gateway": vercelAiGatewayRules,
  "@zeqqat/youtube": youtubeRules,
};

export function rulesFor(integration: string): IntegrationRules | undefined {
  return RULES[integration];
}

// Runs an integration's reword, trim and explain rules on a successful result.
export function applyRules(integration: string, tool: string, data: unknown): Trimmed {
  const r = rulesFor(integration);
  if (!r) return { data, notes: [] };
  data = r.reword ? r.reword(tool, data) : data;
  const trimmed = r.trim?.(tool, data) ?? { data, notes: [] };
  return { data: trimmed.data, notes: [...trimmed.notes, ...(r.explain?.(tool, trimmed.data) ?? [])] };
}

export function pagedToolFor(integration: string, tool: string): string | undefined {
  return rulesFor(integration)?.pagedTool?.(tool);
}

export function explainError(integration: string, tool: string, status: number, body: unknown): string | undefined {
  return rulesFor(integration)?.explainError?.(tool, status, body);
}

// Zeqqat's own knowledge of one integration's API: the fixes it applies
// between the agent and that app so the agent gets more value from it.
//
// Each integration that needs any keeps them in one file next to its
// catalog, `catalog/<slug>/rules.ts`, so anyone can open that file and see
// every bit of custom logic Zeqqat has for that app. This file is the
// engine: it knows nothing about any app, only how to run the rules an
// integration has. An integration with no rules file passes through as is.
//
// Rules only ever change what the agent reads. The call log keeps the
// app's full, untrimmed response.

import { dokployRules } from "../catalog/dokploy/rules";
import { githubRules } from "../catalog/github/rules";
import { googleAnalyticsRules } from "../catalog/google_analytics/rules";
import { openshipRules } from "../catalog/openship/rules";
import { searchConsoleRules } from "../catalog/search_console/rules";
import { umamiRules } from "../catalog/umami/rules";

export type Trimmed = { data: unknown; notes: string[] };

export type IntegrationRules = {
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
  "@zeqqat/openship": openshipRules,
  "@zeqqat/google_analytics": googleAnalyticsRules,
  "@zeqqat/search_console": searchConsoleRules,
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

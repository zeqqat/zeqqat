// Zeqqat's custom logic for Openship (@zeqqat/openship). The engine that
// runs it is lib/integration-rules.ts.
//
// - names: Openship calls a variable's or a job's name `key`.
// - explainError: Openship's error codes in plain words, with what to do
//   next. Its tools are reached through its MCP server, which answers every
//   refusal as a tool error with a `code`, so the code is what says why.

import type { IntegrationRules } from "../../lib/integration-rules";

const MANAGE = "An owner can replace the token, or sign in again, on the instance's Manage tab.";

const BY_CODE: Record<string, string> = {
  TOKEN_READ_ONLY: `This Openship connection is read only, so it can't change anything. ${MANAGE}`,
  TOKEN_ORG_SCOPE: "This Openship connection belongs to one workspace, and the call named another. Leave organizationId out, or connect an Openship instance for that workspace too.",
  TOKEN_ORG_UNBOUND: `This Openship token isn't tied to a workspace, so Openship refuses it. ${MANAGE}`,
  INSTANCE_SCOPE_REQUIRED: "Openship lets only its own administrator do this, signed in to Openship itself. A token or a connected AI never can, so don't ask for a wider token.",
  INSUFFICIENT_ROLE: "The Openship user behind this connection doesn't have the role for this. Someone with the owner or admin role has to do it, or connect their own access.",
  INVALID_TOOL_ARGUMENTS:
    "Openship didn't accept the inputs. Path values (like id) go at the top level, filters inside query and everything else inside body. Use zeqqat_describe for the exact fields.",
  NOT_FOUND: "Openship didn't find it. It answers the same when this connection isn't allowed to see it, so check the id, then what the token may reach.",
};

function explainError(tool: string, status: number, body: unknown): string | undefined {
  if (status === 401) return `Openship didn't accept the token: it was revoked or ran out. ${MANAGE}`;
  if (typeof body === "string" && /Unknown tool/i.test(body)) {
    return `This Openship doesn't have ${tool}: some tools exist only on a self-hosted Openship, and an older version has fewer.`;
  }
  const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined;
  return typeof code === "string" ? BY_CODE[code] : undefined;
}

export const openshipRules: IntegrationRules = { names: ["key"], explainError };

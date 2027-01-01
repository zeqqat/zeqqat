import { findEndpoint } from "../../catalog";
import type { McpContext } from "../../mcp-auth";
import { allowedKinds, type ReachableInstance } from "../../mcp-context";
import { RUN_TOOL, TOOL_NAMES, toolDescribe, toolRun, toolSearch, type RunKind } from "../../mcp-tools";
import { toolAllowed } from "../../policies";
import { changeKey } from "../../workflows/engine";
import { type ToolResult } from "../../executor";
import type { Tool } from "./chat";

// What the model of a scheduled lap can do: look tools up, run the ones the
// person's policies allow, and say how its step went. The same built-ins any
// agent gets, run by the same code, so every call is checked and logged the
// same way. Deletes are left out: nobody is there to stop one.

const str = (description: string) => ({ type: "string", description });
const tool = (name: string, description: string, properties: object, required: string[] = []): Tool => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });

const WHAT: Record<"read" | "create" | "edit", string> = { read: "Run a read tool (changes nothing).", create: "Run a create tool (adds something new).", edit: "Run an edit tool (changes something, deploys, or sends a message)." };
const KINDS = ["read", "create", "edit"] as const;

export const DONE = "step_done";
export const CHECKED = "check_result";
export const LEAVE = "leave_to_user";
export const FINISH = "finish_lap";

const OWN: Tool[] = [
  tool(DONE, "The AI step you were given is done. result holds what it made, by name.", { result: { type: "object", description: "What the step made: the fields asked for, and anything a later step needs" } }, ["result"]),
  tool(CHECKED, "Answer to a human check: is its rule true now? If so, the person is asked your question and the lap waits for the answer.", { fires: { type: "boolean" }, question: str("When it is true: the question, in plain words a person can answer with yes or no, with what they need to know to decide") }, ["fires"]),
  tool(LEAVE, "Only when this step can't be done with the tools here (it needs the person's browser, a file on their computer, or a sign-in): hands the lap to the person's own AI.", { why: str("What is left to do and why it can't be done here, in a sentence or two for the person") }, ["why"]),
  tool(
    FINISH,
    "Close the lap, when you are asked to, or earlier when something blocks it.",
    {
      summary: str("What happened this lap, in plain words for the person. Only what really happened"),
      status: { type: "string", enum: ["done", "stopped", "failed"] },
      kpi: { type: "number", description: "The KPI, when you were told that you report it" },
      kpiNote: str("Where that number came from"),
      lessons: { type: "array", maxItems: 3, items: { type: "object", properties: { title: { type: "string" }, note: { type: "string" } }, required: ["title", "note"] }, description: "Only what is new and worth knowing next lap" },
      dropLessons: { type: "array", items: { type: "string" }, description: "Titles of lessons that turned out wrong" },
    },
    ["summary"],
  ),
];

export async function toolsFor(ctx: McpContext, instances: ReachableInstance[]): Promise<Tool[]> {
  const kinds = instances.length ? await allowedKinds(instances, ctx.callerRole) : new Set<string>();
  const run = KINDS.filter((k) => kinds.has(k)).map((k) =>
    tool(RUN_TOOL[k], `${WHAT[k]} name is an operationId from ${TOOL_NAMES.search}, instance one of the instances you were given.`, { name: str("operationId"), instance: str("Instance name"), inputs: { type: "object", description: `The tool's inputs, as ${TOOL_NAMES.describe} shows them` } }, ["name", "instance", "inputs"]),
  );
  const look = run.length
    ? [
        tool(TOOL_NAMES.search, "Find tools in the connected apps.", { query: str('For example "deploy logs"'), limit: { type: "integer", minimum: 1, maximum: 25 } }, ["query"]),
        tool(TOOL_NAMES.describe, "One tool's inputs and outputs.", { name: str("operationId"), instance: str("Instance name") }, ["name"]),
      ]
    : [];
  return [...look, ...run, ...OWN];
}

export const runKind = (name: string): RunKind | null => KINDS.find((k) => RUN_TOOL[k] === name) ?? null;

// The change a call would make, when it is one the policies allow. Null for
// reads, and for calls Zeqqat will refuse anyway: those need nobody's yes.
export async function changeIn(kind: RunKind, args: Record<string, unknown>, instances: ReachableInstance[]): Promise<{ key: string; text: string } | null> {
  if (kind === "read") return null;
  const on = instances.find((i) => i.alias === args.instance);
  const e = on && typeof args.name === "string" ? await findEndpoint(args.name, [on.integrationId]) : null;
  if (!on || !e || e.kind !== kind || !toolAllowed(on.access, e)) return null;
  return { key: changeKey(e), text: `${e.name} (${e.kind}) in ${on.integrationTitle}, on "${on.alias}"` };
}

export async function runTool(ctx: McpContext, name: string, args: Record<string, unknown>): Promise<ToolResult | null> {
  if (name === TOOL_NAMES.search) return toolSearch(ctx, args as { query?: string; limit?: number });
  if (name === TOOL_NAMES.describe) return toolDescribe(ctx, args as { name?: string; instance?: string });
  const kind = runKind(name);
  return kind ? toolRun(ctx, kind, args as Parameters<typeof toolRun>[2]) : null;
}

import { LOOP_ACTIONS } from "./runtime";

// What tools/list says about zeqqat_loop: when to use it and its inputs.
// Everything about one loop comes back from action "open", and how to write
// one from action "guide", so this stays short.

export const LOOP_TOOL_TEXT =
  'Run, make or change a Zeqqat loop: steps you go round again and again to move one number, its KPI. One trip round is a lap. When the user pastes a /loops/ link or asks to run a loop, call action "open" with it and do what it returns. ' +
  '"step" runs a workflow step (Zeqqat makes its calls itself), keeps an ai step\'s result or records a human check. "finish" closes the lap. ' +
  'To make or change one, read action "guide" first, agree the KPI and steps with the user, then "save". "list" and "view" only read.';

const text = (description: string) => ({ type: "string", description }) as const;

export const LOOP_INPUT_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: [...LOOP_ACTIONS] },
    loop: text("Its link, @account/slug, or a slug in this account"),
    lap: text("step, finish: the lap id from open"),
    step: text("step: the step's id"),
    result: { type: "object", description: "step: what an ai step made, for later steps" },
    question: text("step, human check: what you are about to ask the user"),
    answer: text("step, human check: what the user said"),
    ok: { type: "boolean", description: "open, step: true only after the user said yes to what Zeqqat asked" },
    unsure: { type: "string", enum: ["sent", "not_sent"], description: "step: what became of a call Zeqqat called unclear" },
    again: { type: "boolean", description: "open: a new lap anyway. step: run it once more" },
    status: { type: "string", enum: ["done", "stopped", "failed"], description: "finish: default done" },
    summary: text("finish: what happened, in plain words"),
    kpi: { type: "number", description: "finish: the KPI, when Zeqqat doesn't read it" },
    kpiNote: text("finish: where that number came from"),
    lessons: { type: "array", maxItems: 3, description: "finish: [{ title, note }] worth knowing next lap", items: { type: "object" } },
    dropLessons: { type: "array", items: { type: "string" }, description: "finish: titles of lessons that turned out wrong" },
    model: text("finish, save: which AI you are"),
    name: text("save"),
    description: text("save: what it does, one or two plain sentences"),
    kind: { type: "string", enum: ["growth", "goal", "guard"] },
    definition: { type: "object", description: 'save: { trigger, steps, kpi, vars }, see action "guide"' },
    vars: { type: "object", description: "save: set values alone, { site: \"...\" }" },
    instances: { type: "object", description: 'save: which instance to use, { coolify: "production" }' },
    whatChanged: text("save, changing a loop: one sentence"),
    why: text("save: why, one sentence"),
    reason: text("Optional. The same one-line reason as this lap's other calls"),
  },
  required: ["action"],
} as const;

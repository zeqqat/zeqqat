import type { WorkflowStep } from "./definition";
import type { RunRow, StepRunRow } from "./engine";

// What a run did, in words, for the agent and for the lap's page: every
// step, whether it was done, and what is known about anything unclear. Pure.

export type StepReport = { id: string; tool: string; instance: string | null; kind: string | null; state: "done" | "skipped" | "failed" | "unclear" | "undone" | "not_undone" | "working" | "not_run"; text: string };

export function stepReports(run: Pick<RunRow, "steps" | "status" | "next">, rows: StepRunRow[]): StepReport[] {
  return (run.steps as WorkflowStep[]).map((s, i) => {
    const r = rows.find((x) => x.position === i);
    const base = { id: s.id, tool: s.calls, instance: r?.instanceAlias ?? null, kind: r?.kind ?? null };
    const note = r?.note ? ` ${r.note}` : "";
    switch (r?.status) {
      case "ok":
        return { ...base, state: "done", text: `Done.${note}` };
      case "skipped":
        return { ...base, state: "skipped", text: `Skipped.${note}` };
      case "let_go":
        return { ...base, state: "failed", text: `Failed, and the workflow went on as it says to.${note}` };
      case "failed":
        return { ...base, state: "failed", text: `Failed.${note}` };
      case "unsure":
        return { ...base, state: "unclear", text: `Unclear.${note}` };
      case "undone":
        return { ...base, state: "undone", text: `Done, then undone.${note}` };
      case "undo_failed":
        return { ...base, state: "not_undone", text: `Done, and NOT undone.${note}` };
      case "sending":
      case "undoing":
      case "waiting":
        return { ...base, state: "working", text: r.status === "waiting" ? note.trim() || "Waiting." : r.status === "undoing" ? "Undoing." : "Running." };
      default:
        return { ...base, state: "not_run", text: run.status === "needs_ok" && i === run.next ? "Waiting for the user's yes. Not sent." : "Not run." };
    }
  });
}

// Whether anything this run changed is still in place, or might be.
export function changedSomething(rows: StepRunRow[]): boolean {
  return rows.some((r) => r.kind !== null && r.kind !== "read" && ["ok", "sending", "unsure", "undoing", "undo_failed"].includes(r.status));
}

// What the run's finished steps hand on: { top_pages: { rows: [...] } }.
export function outputsOf(rows: StepRunRow[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const r of rows) if (r.status === "ok") out[r.stepId] = r.output ?? {};
  return out;
}

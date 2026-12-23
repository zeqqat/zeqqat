"use client";

import { useActionState, useState } from "react";
import { saveLoopAction } from "../../lib/actions/loops";
import { KIND_TEXT, LOOP_KINDS, slotKey, slotsOf, type LoopDefinition, type LoopKind, type LoopStep } from "../../lib/loops/definition";

// The form behind New loop and Edit loop. Everything people change by hand
// has its own field; what a workflow calls is edited as the text your AI
// writes, since it needs exact tool names. The server checks it all again
// (parseDefinition) and says what to fix.

type Row = { key: number; id?: string; title: string; type: LoopStep["type"]; about: string; body: string; rest: Partial<LoopStep> };
type Val = { key: number; name: string; value: string; about: string };

let nextKey = 1;

const EMPTY_WORKFLOW = `[
  {
    "id": "visitors",
    "calls": "umami.getWebsiteStats",
    "inputs": {},
    "outputs": { "total": "visitors" }
  }
]`;

function rowOf(s: LoopStep): Row {
  const { id, title, type, about, steps, instructions, rule, ...rest } = s;
  return { key: nextKey++, id, title, type, about: about ?? "", body: type === "workflow" ? JSON.stringify(steps ?? [], null, 2) : type === "ai" ? instructions ?? "" : rule ?? "", rest };
}

const BODY: Record<LoopStep["type"], { label: string; hint: string }> = {
  workflow: { label: "What Zeqqat runs", hint: "Tool calls, in order. Your AI can write these for you." },
  ai: { label: "What the AI is told", hint: "" },
  check: { label: "Ask me only if", hint: "" },
};

export function LoopEditor({
  base,
  loop,
  workspaces,
  workspaceId,
}: {
  base: string;
  loop?: { id: string; slug: string; name: string; description: string; kind: LoopKind; def: LoopDefinition };
  // The workspaces it may go in, and the one it is in now.
  workspaces: { id: string; name: string }[];
  workspaceId: string | null;
}) {
  // One in a workspace this person can't change stays where it is.
  const mayMove = !loop || !workspaceId || workspaces.some((w) => w.id === workspaceId);
  const def = loop?.def;
  const [state, action, pending] = useActionState(saveLoopAction, null);
  const [kind, setKind] = useState<LoopKind>(loop?.kind ?? "growth");
  const [trigger, setTrigger] = useState<"interval" | "event" | "manual">(def?.trigger.type ?? "interval");
  const [when, setWhen] = useState(def?.trigger.every ?? def?.trigger.event ?? (def ? "" : "Every Monday 9:00"));
  const [runsNote, setRunsNote] = useState(def?.runsNote ?? "");
  const [rows, setRows] = useState<Row[]>(() => (def ? def.steps.map(rowOf) : [{ key: nextKey++, title: "", type: "ai", about: "", body: "", rest: {} }]));
  const [vals, setVals] = useState<Val[]>(() => Object.entries(def?.vars ?? {}).map(([name, value]) => ({ key: nextKey++, name, value, about: def?.varsAbout?.[name] ?? "" })));
  const [picks, setPicks] = useState<Record<string, string>>(def?.instances ?? {});
  const [kpi, setKpi] = useState({
    name: def?.kpi.name ?? "",
    unit: def?.kpi.unit ?? "",
    aim: def?.kpi.aim ?? "up",
    target: def?.kpi.target?.toString() ?? "",
    min: def?.kpi.min?.toString() ?? "",
    max: def?.kpi.max?.toString() ?? "",
    read: def?.kpi.read ? JSON.stringify(def.kpi.read, null, 2) : "",
  });
  const [pause, setPause] = useState((def?.pauseAfterBadLaps ?? 2).toString());

  const badJson: string[] = [];
  const json = (raw: string, where: string) => {
    try {
      return raw.trim() ? JSON.parse(raw) : undefined;
    } catch {
      badJson.push(`${where} isn't valid JSON.`);
      return undefined;
    }
  };
  const definition = {
    trigger: { type: trigger, ...(trigger === "interval" ? { every: when } : trigger === "event" ? { event: when } : {}) },
    runsNote,
    steps: rows.map((r, i) => ({
      ...r.rest,
      ...(r.id ? { id: r.id } : {}),
      title: r.title,
      type: r.type,
      about: r.about,
      ...(r.type === "workflow" ? { steps: json(r.body, `"${r.title || `Step ${i + 1}`}"`) } : r.type === "ai" ? { instructions: r.body } : { rule: r.body }),
    })),
    kpi: { name: kpi.name, unit: kpi.unit, aim: kpi.aim, target: kind === "goal" ? kpi.target : undefined, min: kind === "guard" ? kpi.min : undefined, max: kind === "guard" ? kpi.max : undefined, read: json(kpi.read, "How Zeqqat reads the KPI") },
    apps: def?.apps,
    vars: Object.fromEntries(vals.filter((v) => v.name).map((v) => [v.name, { value: v.value, about: v.about }])),
    instances: Object.fromEntries(Object.entries(picks).filter(([, v]) => v.trim())),
    pauseAfterBadLaps: pause,
  };

  const set = (key: number, more: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...more } : r)));
  const move = (i: number, by: number) =>
    setRows((all) => {
      const out = [...all];
      const [r] = out.splice(i, 1);
      out.splice(i + by, 0, r);
      return out;
    });
  const errors = [...badJson, ...(state?.errors ?? [])];
  const slots = def ? slotsOf(def).map((s) => slotKey(s.app, s.instance)) : [];

  return (
    <form action={action} className="zq-lp-form">
      <input type="hidden" name="base" value={base} />
      {loop && <input type="hidden" name="loop_id" value={loop.id} />}
      <input type="hidden" name="definition" value={JSON.stringify(definition)} />

      <label>
        <span>Name</span>
        <input className="zq-input" name="name" defaultValue={loop?.name} maxLength={80} required placeholder="Weekly SEO loop" />
      </label>
      <label>
        <span>What it does</span>
        <textarea className="zq-input" name="description" defaultValue={loop?.description} maxLength={600} rows={2} />
      </label>
      {mayMove && workspaces.length > 1 && (
        <label>
          <span>Workspace</span>
          <select className="zq-select" name="workspace_id" defaultValue={workspaceId ?? workspaces[0].id}>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset>
        <legend>Kind</legend>
        {LOOP_KINDS.map((k) => (
          <label key={k} className="zq-lp-radio">
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
            <span>
              <b>{KIND_TEXT[k].label}</b> {KIND_TEXT[k].about}
            </span>
          </label>
        ))}
      </fieldset>

      <h3>When it runs</h3>
      <div className="zq-lp-pair">
        <label>
          <span>Starts</span>
          <select className="zq-select" value={trigger} onChange={(e) => setTrigger(e.target.value as typeof trigger)}>
            <option value="interval">On a schedule</option>
            <option value="event">After something happens</option>
            <option value="manual">When I ask</option>
          </select>
        </label>
        {trigger !== "manual" && (
          <label>
            <span>{trigger === "interval" ? "How often" : "After what"}</span>
            <input className="zq-input" value={when} maxLength={60} onChange={(e) => setWhen(e.target.value)} placeholder={trigger === "interval" ? "Every Monday 9:00" : "After each deploy"} />
          </label>
        )}
      </div>
      {trigger !== "manual" && (
        <label>
          <span>Why then (optional)</span>
          <input className="zq-input" value={runsNote} onChange={(e) => setRunsNote(e.target.value)} />
        </label>
      )}

      <h3>Steps</h3>
      {rows.map((r, i) => (
        <fieldset key={r.key} className="zq-lp-step">
          <legend>Step {i + 1}</legend>
          <div className="zq-lp-pair">
            <label>
              <span>Title</span>
              <input className="zq-input" value={r.title} maxLength={80} onChange={(e) => set(r.key, { title: e.target.value })} placeholder="Find weak pages" />
            </label>
            <label>
              <span>Who does it</span>
              <select className="zq-select" value={r.type} onChange={(e) => set(r.key, { type: e.target.value as Row["type"], body: e.target.value === "workflow" ? EMPTY_WORKFLOW : "" })}>
                <option value="workflow">Zeqqat, the same every lap</option>
                <option value="ai">The AI</option>
                <option value="check">Me, only sometimes</option>
              </select>
            </label>
          </div>
          <label>
            <span>In a sentence (optional)</span>
            <input className="zq-input" value={r.about} onChange={(e) => set(r.key, { about: e.target.value })} />
          </label>
          <label>
            <span>{BODY[r.type].label}</span>
            <textarea className={`zq-input${r.type === "workflow" ? " is-code" : ""}`} value={r.body} rows={r.type === "workflow" ? 10 : 3} spellCheck={r.type !== "workflow"} onChange={(e) => set(r.key, { body: e.target.value })} />
            {BODY[r.type].hint && <small>{BODY[r.type].hint}</small>}
          </label>
          <div className="zq-lp-rowacts">
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)}>
              Move up
            </button>
            <button type="button" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
              Move down
            </button>
            <button type="button" disabled={rows.length === 1} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
              Remove
            </button>
          </div>
        </fieldset>
      ))}
      {rows.length < 12 && (
        <button type="button" className="zq-action zq-action-sm" onClick={() => setRows((all) => [...all, { key: nextKey++, title: "", type: "ai", about: "", body: "", rest: {} }])}>
          + Add a step
        </button>
      )}

      <h3>KPI</h3>
      <div className="zq-lp-pair">
        <label>
          <span>The number it moves</span>
          <input className="zq-input" value={kpi.name} maxLength={120} onChange={(e) => setKpi({ ...kpi, name: e.target.value })} placeholder="Clicks from Google, last 28 days" />
        </label>
        <label>
          <span>Counted in</span>
          <input className="zq-input" value={kpi.unit} maxLength={30} onChange={(e) => setKpi({ ...kpi, unit: e.target.value })} placeholder="clicks" />
        </label>
      </div>
      <div className="zq-lp-pair">
        {kind !== "guard" && (
          <label>
            <span>Better is</span>
            <select className="zq-select" value={kpi.aim === "hold" ? "up" : kpi.aim} onChange={(e) => setKpi({ ...kpi, aim: e.target.value as "up" })}>
              <option value="up">More</option>
              <option value="down">Less</option>
            </select>
          </label>
        )}
        {kind === "goal" && (
          <label>
            <span>Stop at</span>
            <input className="zq-input" inputMode="decimal" value={kpi.target} onChange={(e) => setKpi({ ...kpi, target: e.target.value })} />
          </label>
        )}
        {kind === "guard" && (
          <>
            <label>
              <span>Never below</span>
              <input className="zq-input" inputMode="decimal" value={kpi.min} onChange={(e) => setKpi({ ...kpi, min: e.target.value })} />
            </label>
            <label>
              <span>Never above</span>
              <input className="zq-input" inputMode="decimal" value={kpi.max} onChange={(e) => setKpi({ ...kpi, max: e.target.value })} />
            </label>
          </>
        )}
      </div>
      <details>
        <summary>How Zeqqat reads it</summary>
        <label>
          <textarea className="zq-input is-code" rows={6} spellCheck={false} value={kpi.read} onChange={(e) => setKpi({ ...kpi, read: e.target.value })} aria-label="How Zeqqat reads the KPI" />
          <small>Empty means the AI reports the number.</small>
        </label>
      </details>

      {(vals.length > 0 || slots.length > 0) && <h3>Your values</h3>}
      {vals.map((v) => (
        <label key={v.key}>
          <span>{v.about || v.name}</span>
          <input className="zq-input" value={v.value} maxLength={1000} onChange={(e) => setVals((all) => all.map((x) => (x.key === v.key ? { ...x, value: e.target.value } : x)))} />
        </label>
      ))}
      {slots.map((k) => (
        <label key={k}>
          <span>Instance for {k} (optional)</span>
          <input className="zq-input" value={picks[k] ?? ""} maxLength={80} onChange={(e) => setPicks({ ...picks, [k]: e.target.value })} placeholder="The first one your MCP URL reaches" />
        </label>
      ))}
      <AddValue taken={vals.map((v) => v.name)} onAdd={(name) => setVals((all) => [...all, { key: nextKey++, name, value: "", about: "" }])} />

      <h3>Safety</h3>
      <label>
        <span>Pause after this many bad laps in a row</span>
        <input className="zq-input is-short" type="number" min={1} max={10} value={pause} onChange={(e) => setPause(e.target.value)} />
      </label>

      {loop && (
        <>
          <h3>This change</h3>
          <label>
            <span>What changed</span>
            <input className="zq-input" name="what_changed" required maxLength={500} />
          </label>
          <label>
            <span>Why (optional)</span>
            <input className="zq-input" name="why" maxLength={500} />
          </label>
        </>
      )}
      {errors.length > 0 && (
        <ul className="zq-form-err" role="alert">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      <div className="zq-lp-btns">
        <a className="zq-action" href={loop ? `${base}/${loop.slug}` : base}>
          Cancel
        </a>
        <button type="submit" className="zq-action zq-action-primary" disabled={pending || badJson.length > 0}>
          {pending ? "Saving" : loop ? "Save as a new version" : "Save loop"}
        </button>
      </div>
    </form>
  );
}

function AddValue({ taken, onAdd }: { taken: string[]; onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  const clean = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return (
    <details>
      <summary>Add a value</summary>
      <div className="zq-lp-addval">
        <input className="zq-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="site" aria-label="Name of the value" />
        <button
          type="button"
          className="zq-action zq-action-sm"
          disabled={!clean || taken.includes(clean)}
          onClick={() => {
            onAdd(clean);
            setName("");
          }}
        >
          Add
        </button>
      </div>
      <small>Steps use it as {`{{vars.${clean || "site"}}}`}. Copies of a public loop start with it empty.</small>
    </details>
  );
}

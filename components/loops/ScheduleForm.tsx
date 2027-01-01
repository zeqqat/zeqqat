"use client";

import { startTransition, useActionState, useState, useSyncExternalStore } from "react";
import { saveScheduleAction } from "../../lib/actions/loop-schedule";
import { DAYS, HOURS, type When } from "../../lib/loops/auto/when";

export type ScheduleFormProps = {
  base: string;
  loopId: string;
  slug: string;
  when: When;
  timeZone: string | null;
  // "<connection id> <workspace id>", and the name people know it by.
  through: { value: string; label: string }[];
  startThrough: string;
  // The loop's AI steps, and which start ticked as left to the person's AI.
  aiSteps: { id: string; title: string; left: boolean }[];
  // A human check needs a model too, whatever is ticked above.
  alwaysAi: boolean;
  pay: { value: string; label: string }[];
  startPay: string;
  connectHref: string;
  models: { id: string; label: string }[];
  more: string[];
  startModel: string;
  levels: { id: string; label: string }[];
  startLevel: string;
  lapLimit: string;
  monthLimit: string;
  // What its fixed steps change each lap, said before Save.
  changes: { key: string; text: string }[];
};

const noop = () => () => {};
// The browser's own zone; the server can't know it.
const useZone = () => useSyncExternalStore(noop, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => null as string | null);
const place = (tz: string) => tz.split("/").at(-1)!.replace(/_/g, " ");

export function ScheduleForm(p: ScheduleFormProps) {
  const [state, action, pending] = useActionState(saveScheduleAction, null);
  const here = useZone();
  const [how, setHow] = useState(p.when.every === "hours" ? String(p.when.hours) : p.when.every === "month" ? "month" : p.when.days.length ? "days" : "day");
  const [zone, setZone] = useState(p.timeZone);
  const [left, setLeft] = useState<string[]>(p.aiSteps.filter((s) => s.left).map((s) => s.id));
  const [pay, setPay] = useState(p.startPay);
  const [model, setModel] = useState(p.models.some((m) => m.id === p.startModel) ? p.startModel : p.startModel ? "other" : p.models[0]?.id ?? "other");
  const at = p.when.every === "hours" ? "09:00" : p.when.at.padStart(5, "0");
  const days = p.when.every === "day" ? p.when.days : [];
  const ai = p.alwaysAi || p.aiSteps.some((s) => !left.includes(s.id));
  const zones = [...new Set([zone, p.timeZone, here, "UTC"].filter((z): z is string => !!z))];
  const timed = how === "day" || how === "days" || how === "month";
  return (
    // Sent by hand: a form with an action empties its fields afterwards, also
    // when something has to be corrected.
    <form
      className="zq-lp-form"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="base" value={p.base} />
      <input type="hidden" name="loop_id" value={p.loopId} />
      <div className="zq-lp-pair">
        <label>
          <span>How often</span>
          <select className="zq-select" name="how" value={how} onChange={(e) => setHow(e.target.value)}>
            <option value="day">Every day</option>
            <option value="days">On some days</option>
            <option value="month">Once a month</option>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h === 1 ? "Every hour" : `Every ${h} hours`}
              </option>
            ))}
          </select>
        </label>
        {how === "month" && (
          <label>
            <span>Day of the month</span>
            <input className="zq-input" name="date" type="number" min={1} max={28} defaultValue={p.when.every === "month" ? p.when.date : 1} required />
          </label>
        )}
        {timed && (
          <label>
            <span>At</span>
            <input className="zq-input" name="at" type="time" defaultValue={at} required />
          </label>
        )}
        <label hidden={!timed}>
          <span>Time zone</span>
          <select className="zq-select" name="time_zone" value={zone ?? here ?? "UTC"} onChange={(e) => setZone(e.target.value)}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {place(z)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {how === "days" && (
        <fieldset className="zq-lp-days">
          <legend>Days</legend>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <label key={d}>
              <input type="checkbox" name="day" value={d} defaultChecked={days.includes(d)} /> <span>{DAYS[d].slice(0, 3)}</span>
            </label>
          ))}
        </fieldset>
      )}

      {p.aiSteps.length > 0 && (
        <fieldset>
          <legend>Steps that need your browser or your files. Zeqqat does the rest, then your own AI picks the lap up there.</legend>
          {p.aiSteps.map((s) => (
            <label key={s.id} className="zq-lp-radio">
              <input type="checkbox" name="leave" value={s.id} checked={left.includes(s.id)} onChange={(e) => setLeft((all) => (e.target.checked ? [...all, s.id] : all.filter((x) => x !== s.id)))} />
              <span>
                <b>{s.title}</b>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {ai && (
        <>
          <h3>Which AI does the thinking</h3>
          {p.pay.length === 0 ? (
            <p>
              Connect your OpenRouter account first. It pays for the model you pick. <a href={p.connectHref}>Connect OpenRouter</a>
            </p>
          ) : (
            <div className="zq-lp-pair">
              <label>
                <span>Paid with</span>
                <select className="zq-select" name="pay" value={pay} onChange={(e) => setPay(e.target.value)}>
                  {p.pay.map((x) => (
                    <option key={x.value} value={x.value}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              {pay === "credits" ? (
                <label>
                  <span>Model</span>
                  <select className="zq-select" name="level" defaultValue={p.startLevel}>
                    {p.levels.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label>
                  <span>Model</span>
                  <select className="zq-select" name="model" value={model} onChange={(e) => setModel(e.target.value)}>
                    {p.models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                    <option value="other">Another model</option>
                  </select>
                </label>
              )}
            </div>
          )}
          {p.pay.length > 0 && pay !== "credits" && model === "other" && (
            <label>
              <span>Its name on OpenRouter</span>
              <input className="zq-input" name="model_id" list="zq-lp-models" defaultValue={p.models.some((m) => m.id === p.startModel) ? "" : p.startModel} placeholder="maker/model" autoComplete="off" />
              <datalist id="zq-lp-models">
                {p.more.map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
              <small>Names that end in :free cost nothing, but can be slow, and some keep what they are sent.</small>
            </label>
          )}
          {p.pay.length > 0 && (
            <>
              <div className="zq-lp-pair">
                <label>
                  <span>A lap costs at most ($)</span>
                  <input className="zq-input" name="lap_limit" inputMode="decimal" defaultValue={p.lapLimit} required />
                </label>
                <label>
                  <span>A month costs at most ($)</span>
                  <input className="zq-input" name="month_limit" inputMode="decimal" defaultValue={p.monthLimit} required />
                </label>
              </div>
              <small>Zeqqat stops before it goes over. What the steps read goes to the model you pick.</small>
            </>
          )}
        </>
      )}

      {p.through.length > 1 ? (
        <label>
          <span>MCP URL it runs through</span>
          <select className="zq-select" name="through" defaultValue={p.startThrough}>
            {p.through.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="through" value={p.startThrough} />
      )}

      {p.changes.length > 0 && (
        <fieldset>
          <legend>Every lap, it may do this without asking you</legend>
          {p.changes.map((c) => (
            <label key={c.key} className="zq-lp-radio">
              <input type="checkbox" name="allow" value={c.key} required />
              <span>{c.text}</span>
            </label>
          ))}
        </fieldset>
      )}

      {(state?.errors.length ?? 0) > 0 && (
        <ul className="zq-form-err" role="alert">
          {state!.errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      <div className="zq-lp-btns">
        <a className="zq-action" href={`${p.base}/${p.slug}`}>
          Cancel
        </a>
        <button type="submit" className="zq-action zq-action-primary" disabled={pending || (ai && p.pay.length === 0)}>
          {pending ? "Saving" : "Save schedule"}
        </button>
      </div>
    </form>
  );
}

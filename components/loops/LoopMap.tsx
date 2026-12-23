import { aimText, KIND_TEXT, type LoopDefinition, type LoopKind } from "../../lib/loops/definition";
import type { KpiView } from "../../lib/loops/pages";

// The loop drawn as a loop: Start, its steps, the KPI check, and round
// again. The middle says only the kind, the lap, the aim and the number.
// On a narrow screen, or with many steps, the same boxes stand in a column.

const R = 210;
const W = 660;
const H = 580;
const CX = 330;
const CY = 290;
const BOX_W = 170;
const BOX_H = 56;
const MAX_ROUND = 8;

export function LoopMap({ def, kind, lap, kpi }: { def: LoopDefinition; kind: LoopKind; lap: number | null; kpi: KpiView }) {
  const nodes = [{ title: "Start", type: "start" }, ...def.steps.map((s) => ({ title: s.title, type: s.type as string })), { title: "KPI check", type: "kpi" }];
  const n = nodes.length;
  const at = (i: number) => (-90 + (i * 360) / n) * (Math.PI / 180);
  const round = n <= MAX_ROUND;
  return (
    <div className="zq-lp-map">
      {round && (
        <div className="zq-lp-ring" style={{ width: W, height: H }}>
          <div className="zq-lp-circle" aria-hidden="true" style={{ left: CX - R, top: CY - R, width: R * 2, height: R * 2 }} />
          {nodes.map((_, i) => {
            const mid = at(i + 0.5);
            return (
              <svg key={i} aria-hidden="true" className="zq-lp-arrow" width="18" height="18" viewBox="0 0 18 18" style={{ left: Math.round(CX + R * Math.cos(mid) - 9), top: Math.round(CY + R * Math.sin(mid) - 9), transform: `rotate(${Math.round((mid * 180) / Math.PI + 90)}deg)` }}>
                <path d="M1 3 L17 9 L1 15 L5 9 Z" />
              </svg>
            );
          })}
          <ol>
            {nodes.map((s, i) => (
              <li key={i} className={`zq-lp-node is-${s.type}`} style={{ left: Math.round(CX + R * Math.cos(at(i)) - BOX_W / 2), top: Math.round(CY + R * Math.sin(at(i)) - BOX_H / 2), width: BOX_W, height: BOX_H }}>
                <b>{s.title}</b>
              </li>
            ))}
          </ol>
          <div className="zq-lp-mid">
            <Middle def={def} kind={kind} lap={lap} kpi={kpi} />
          </div>
        </div>
      )}
      <div className={`zq-lp-stack${round ? "" : " is-always"}`}>
        <div className="zq-lp-mid">
          <Middle def={def} kind={kind} lap={lap} kpi={kpi} />
        </div>
        <ol>
          {nodes.map((s, i) => (
            <li key={i}>
              <span className={`zq-lp-node is-${s.type}`}>
                <b>{s.title}</b>
              </span>
            </li>
          ))}
        </ol>
        <p>Then round again.</p>
      </div>
      <div className="zq-lp-legend">
        <span>
          <i className="is-workflow" aria-hidden="true" />
          Workflow, Zeqqat runs it
        </span>
        <span>
          <i className="is-ai" aria-hidden="true" />
          AI step
        </span>
        <span>
          <i className="is-check" aria-hidden="true" />
          Human check, only sometimes
        </span>
      </div>
    </div>
  );
}

function Middle({ def, kind, lap, kpi }: { def: LoopDefinition; kind: LoopKind; lap: number | null; kpi: KpiView }) {
  return (
    <>
      <div className="zq-lp-mid-k">
        <b className={`is-${kind}`}>{KIND_TEXT[kind].label}</b>
        {lap ? ` · Lap ${lap}` : ""}
      </div>
      <div className="zq-lp-mid-a">{aimText(def.kpi)}</div>
      {kpi.value !== null && <div className="zq-lp-mid-n">{kpi.value}</div>}
      {kpi.value !== null && (
        <div className={`zq-lp-mid-c${kpi.change ? (kpi.change.good ? " is-good" : " is-bad") : ""}`}>
          {[def.kpi.unit, kpi.change ? `${kpi.change.arrow} ${kpi.change.short}` : ""].filter(Boolean).join(", ")}
        </div>
      )}
    </>
  );
}

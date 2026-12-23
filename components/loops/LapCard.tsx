import type { LapCard as Lap } from "../../lib/loops/pages";
import { RelTime } from "../activity/Time";
import { AgentMark, agentName } from "../Marks";
import "./loops.css";

export const LAP_STATE: Record<string, string> = { running: "Running now", failed: "Failed", stopped: "Stopped" };

export function LapIcon({ size = 14 }: { size?: number }) {
  return (
    <svg className="zq-lp-lapic" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" />
    </svg>
  );
}

// One lap among the requests in Activity: which loop, which lap, when, the
// start of what it did, and the AI that ran it. The whole card opens that lap
// on the loop's Laps tab. `base` is the account or workspace it is shown in.
export function LapCard({ lap, base }: { lap: Lap; base: string }) {
  return (
    <div className="zq-rc is-link is-lap">
      <a className="zq-rc-link" href={`${base}/loops/${lap.slug}?tab=laps#lap-${lap.number}`} aria-label={`Open lap ${lap.number} of ${lap.loop}`} />
      <span className="zq-lp-lapav">
        <LapIcon size={17} />
      </span>
      <div className="zq-rc-body">
        <div className="zq-lp-laptop">
          <b>{lap.loop}</b>
          <span className="zq-lp-tag is-growth">Lap {lap.number}</span>
          {LAP_STATE[lap.status] && <span className={`zq-lp-tag ${lap.status === "running" ? "is-goal" : "is-warn"}`}>{LAP_STATE[lap.status]}</span>}
          <span className="zq-rc-sep">·</span>
          <RelTime iso={lap.at} />
        </div>
        {lap.summary && <p className="zq-lp-lapsum">{lap.summary}</p>}
        {lap.host && (
          <div className="zq-rc-foot">
            <span className="zq-rc-via">
              lap by <AgentMark host={lap.host} size={13} />
              <b>{agentName(lap.host)}</b>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

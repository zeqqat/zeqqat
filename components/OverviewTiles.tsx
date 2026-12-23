import type { LoopStats } from "../lib/loops/pages";
import type { TodayStats } from "../lib/overview";
import { LapIcon } from "./loops/LapCard";
import { AgentMark, agentName, DokployMark } from "./Marks";

// The overview's six tiles. Each one is a question people open the
// dashboard with, read from a number plus a glyph, and opens the page that
// explains it. Top row is the work (calls and loops), bottom row is the
// workspace's setup (changes rarely). Colour only shows when a count is
// worth looking at: amber for blocked, mint for hidden secrets, amber dots
// for instances that aren't reachable.

type Instance = { alias: string; lastStatus: string | null };
type Person = { name: string; image: string | null };

const MAX_FACES = 4;

export function OverviewTiles({
  stats,
  loops,
  agentHosts,
  instances,
  people,
  base,
}: {
  base: string; // the workspace's pages, /<username>/<workspace>
  stats: TodayStats;
  loops: LoopStats;
  agentHosts: string[];
  instances: Instance[];
  people: Person[];
}) {
  const agentLabel = agentHosts.map(agentName).join(", ");
  const instLabel = instances.map((i) => `${i.alias} ${statusWord(i.lastStatus)}`).join(", ");

  return (
    <div className="zq-stats zq-kpis">
      <a href={`${base}/activity?when=today`} className="zq-stat zq-kpi">
        <CallsToday stats={stats} />
      </a>

      <a href={`${base}/activity?when=today&show=blocked`} className={`zq-stat zq-kpi${stats.blockedToday ? " is-blocked" : ""}`}>
        <span className="zq-kpi-l">Blocked</span>
        <span className="zq-kpi-row">
          <span className="zq-stat-n">{stats.blockedToday}</span>
          <span className="zq-kpi-ic" aria-hidden="true">
            <svg viewBox="0 0 10 10">
              <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
            </svg>
          </span>
        </span>
      </a>

      <a href={`${base}/loops`} className="zq-stat zq-kpi">
        <LoopsAndLaps {...loops} />
      </a>

      <a href={`${base}/agents`} className="zq-stat zq-kpi">
        <span className="zq-kpi-l">Agents</span>
        <span className="zq-kpi-row">
          <span className="zq-stat-n">{agentHosts.length}</span>
          <span className="zq-kpi-stack" title={agentLabel} aria-label={agentLabel || undefined}>
            {agentHosts.slice(0, MAX_FACES).map((h) => (
              <span key={h} className="zq-kpi-ag">
                <AgentMark host={h} size={14} />
              </span>
            ))}
            {agentHosts.length > MAX_FACES && <span className="zq-kpi-ag is-more">+{agentHosts.length - MAX_FACES}</span>}
          </span>
        </span>
      </a>

      <a href={`${base}/apps`} className="zq-stat zq-kpi">
        <span className="zq-kpi-l">Instances</span>
        <span className="zq-kpi-row">
          <span className="zq-stat-n">{instances.length}</span>
          <span className="zq-kpi-inst" title={instLabel} aria-label={instLabel || undefined}>
            <DokployMark size={15} />
            {instances.slice(0, 8).map((i) => (
              <i key={i.alias} className={`is-${dotState(i.lastStatus)}`} />
            ))}
          </span>
        </span>
      </a>

      <a href={`${base}/members`} className="zq-stat zq-kpi">
        <span className="zq-kpi-l">Members</span>
        <span className="zq-kpi-row">
          <span className="zq-stat-n">{people.length}</span>
          <span className="zq-kpi-stack" title={people.map((p) => p.name).join(", ")}>
            {people.slice(0, MAX_FACES).map((p, i) => (
              <span key={i} className="zq-kpi-ag is-person" aria-hidden="true">
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image} alt="" referrerPolicy="no-referrer" />
                ) : (
                  (p.name.trim().charAt(0) || "?").toUpperCase()
                )}
              </span>
            ))}
            {people.length > MAX_FACES && <span className="zq-kpi-ag is-more">+{people.length - MAX_FACES}</span>}
          </span>
        </span>
      </a>
    </div>
  );
}

// Today's calls: how many, a bar per hour, and under them the blocked ones
// and the hidden secrets in the colours they have in the bars.
export function CallsToday({ stats }: { stats: TodayStats }) {
  const peak = Math.max(1, ...stats.hourly.map((h) => h.all));
  return (
    <>
      <span className="zq-kpi-l">Calls today</span>
      <span className="zq-kpi-row">
        <span className="zq-stat-n">{stats.callsToday}</span>
        <span className="zq-kpi-spark" role="img" aria-label="Calls per hour today (UTC)">
          {stats.hourly.map((h, i) => (
            <i
              key={i}
              className={h.all === 0 ? "is-zero" : undefined}
              style={{ height: `${Math.max(8, Math.round((h.all / peak) * 100))}%` }}
              title={`${String(i).padStart(2, "0")}:00 UTC · ${h.all} ${h.all === 1 ? "call" : "calls"}${h.blocked ? `, ${h.blocked} blocked` : ""}${h.hidden ? `, ${h.hidden} with secrets hidden` : ""}`}
            >
              {h.blocked > 0 && <s className="is-blocked" style={{ height: `${(h.blocked / h.all) * 100}%` }} />}
              {h.hidden > 0 && <s className="is-hidden" style={{ height: `${(h.hidden / h.all) * 100}%` }} />}
            </i>
          ))}
        </span>
      </span>
      {(stats.blockedToday > 0 || stats.redactedToday > 0) && (
        <span className="zq-kpi-key">
          {stats.blockedToday > 0 && (
            <span>
              <s className="is-blocked" />
              {stats.blockedToday} blocked
            </span>
          )}
          {stats.redactedToday > 0 && (
            <span>
              <s className="is-hidden" />
              {stats.redactedToday} {stats.redactedToday === 1 ? "secret" : "secrets"} hidden
            </span>
          )}
        </span>
      )}
    </>
  );
}

export function LoopsAndLaps({ loops, laps, lapsToday }: LoopStats) {
  return (
    <>
      <span className="zq-kpi-l">Loops</span>
      <span className="zq-kpi-row">
        <span className="zq-stat-n">{loops}</span>
        <span className="zq-kpi-laps">
          <LapIcon size={13} />
          <b>{laps}</b> {laps === 1 ? "lap" : "laps"}
        </span>
      </span>
      {lapsToday > 0 && (
        <span className="zq-kpi-key">
          <span>
            {lapsToday} {lapsToday === 1 ? "lap" : "laps"} today
          </span>
        </span>
      )}
    </>
  );
}

function dotState(status: string | null): "ok" | "warn" | "unknown" {
  if (status === "ok") return "ok";
  if (status === null) return "unknown";
  return "warn";
}

function statusWord(status: string | null) {
  if (status === "ok") return "reachable";
  if (status === "bad_key") return "key rejected";
  if (status === "signed_out") return "needs a new sign-in";
  if (status === null) return "not checked";
  return "unreachable";
}

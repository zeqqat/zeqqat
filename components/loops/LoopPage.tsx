import { notFound } from "next/navigation";
import { AgentMark, agentName } from "../Marks";
import { CrumbLast } from "../AppShell";
import { JsonView } from "../activity/JsonView";
import { RelTime } from "../activity/Time";
import { accountHref, hrefIn, requireAccount, requireWorkspace } from "../../lib/guard";
import { fmtNum, kpiVerdict, slotKey, slotsOf, runsText, varsToSet, type LoopDefinition } from "../../lib/loops/definition";
import { lapChanges, type LapChange } from "../../lib/loops/changes";
import { atText, autoViews } from "../../lib/loops/auto/schedule";
import { dollars } from "../../lib/paid/settings";
import { cardsOf, inWorkspaces, kpiView, lapRuns, loopRights } from "../../lib/loops/pages";
import { getLoopBySlug, lapsOf, lessonsOf, versionsOf, type LoopWithOwner } from "../../lib/loops/store";
import { listUserWorkspaces } from "../../lib/workspace";
import { updateCopyAction } from "../../lib/actions/loops";
import { LessonCard } from "./LessonCard";
import { LAP_STATE } from "./LapCard";
import { LoopCard, OwnerAvatar } from "./LoopCard";
import { LoopMap } from "./LoopMap";
import { ScheduleBox, WaitingBox } from "./Schedule";
import "./loops.css";

const TABS = [
  ["loop", "Loop"],
  ["laps", "Laps"],
  ["lessons", "Lessons"],
  ["versions", "Versions"],
] as const;

const ERRORS: Record<string, string> = {
  owner_only: "Only an owner of this account can do that.",
  no_access: "You can look at this loop but not change it.",
  not_yours: "Only the person who set the schedule can do that.",
  lap_open: "A lap is open already, or the loop is stopped.",
};

type Scope = "account" | "workspace";

export async function loopScope(scope: Scope) {
  const w = scope === "workspace" ? await requireWorkspace() : null;
  const { user, acct } = w ? { user: w.user, acct: w.ws } : await requireAccount();
  return { user, acct, ws: w?.ws ?? null, base: w ? hrefIn(w.ws, "/loops") : accountHref(acct, "/loops") };
}

// One loop's page: its card, then Loop, Laps, Lessons and Versions.
export async function LoopPage({ slug, query, scope }: { slug: string; query: Record<string, string | string[] | undefined>; scope: Scope }) {
  const { user, acct, base } = await loopScope(scope);
  const l = await getLoopBySlug(acct.organizationSlug, slug);
  if (!l || l.organizationId !== acct.organizationId) notFound();
  const rights = await loopRights(user.id, acct);
  const cards = await cardsOf([l], acct.organizationId);
  const [card] = scope === "account" ? inWorkspaces(cards, [l], await listUserWorkspaces(user.id)) : cards;
  const tab = TABS.some(([t]) => t === query.tab) ? (query.tab as string) : "loop";
  const error = typeof query.error === "string" ? ERRORS[query.error] : undefined;
  return (
    <div className="zq-lp-col">
      <CrumbLast text={l.name} />
      {error && <p className="zq-form-err">{error}</p>}
      <LoopCard l={l.waiting ? { ...card, needs: null } : card} base={base} rights={rights} heading shareOpen={query.share === "1"} />
      {l.updateAvailable && (
        <div className="zq-lp-box is-row">
          <span>
            {l.copiedFromName} has a newer version, v{l.updateAvailable}. Taking it replaces your changes to the steps and keeps your values, laps and lessons.
          </span>
          {rights.edit && (
            <form action={updateCopyAction}>
              <input type="hidden" name="loop_id" value={l.id} />
              <input type="hidden" name="base" value={base} />
              <button type="submit" className="zq-action zq-action-sm">
                Update
              </button>
            </form>
          )}
        </div>
      )}
      {l.waiting && <WaitingBox l={l} base={base} w={l.waiting} userId={user.id} prompt={card.prompt} />}
      <nav className="zq-lp-tabs" aria-label="Loop">
        {TABS.map(([t, label]) => (
          <a key={t} href={t === "loop" ? `${base}/${l.slug}` : `?tab=${t}`} className={tab === t ? "is-on" : undefined} aria-current={tab === t ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      {tab === "loop" && <LoopTab l={l} editHref={rights.edit ? `${base}/${l.slug}/edit` : null} schedule={<ScheduleBox l={l} base={base} edit={rights.edit} userId={user.id} />} />}
      {tab === "laps" && <LapsTab l={l} userId={user.id} />}
      {tab === "lessons" && <LessonsTab l={l} />}
      {tab === "versions" && <VersionsTab l={l} />}
    </div>
  );
}

function Box({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="zq-lp-box">
      <h3>{label}</h3>
      {children}
    </section>
  );
}

const TYPE_TEXT = { workflow: "Workflow", ai: "AI step", check: "Human check" } as const;

// A loop's steps in words, each opening to exactly what Zeqqat runs or the
// AI is told.
export function StepList({ def }: { def: LoopDefinition }) {
  return (
    <ol className="zq-lp-steps">
      {def.steps.map((s) => (
        <li key={s.id}>
          <div>
            <b>{s.title}</b> <span className={`zq-lp-type is-${s.type}`}>{TYPE_TEXT[s.type]}</span>
          </div>
          {s.about && <p>{s.about}</p>}
          {s.type === "check" && <p>Asks only if this is true: {s.rule}</p>}
          {s.type === "ai" && s.instructions && s.instructions !== s.about && (
            <details>
              <summary>What the AI is told</summary>
              <p className="zq-lp-pre">{s.instructions}</p>
            </details>
          )}
          {s.type === "workflow" && (
            <details>
              <summary>What Zeqqat runs</summary>
              <ol className="zq-lp-calls">
                {(s.steps ?? []).map((w) => (
                  <li key={w.id}>
                    <code>{w.calls}</code>
                    {w.about ? ` ${w.about}` : ""}
                    {w.if ? <small> Only if {w.if}</small> : null}
                    {w.requires_approval ? <small> Asks first</small> : null}
                    {w.inputs && Object.keys(w.inputs).length > 0 && <pre>{JSON.stringify(w.inputs, null, 2)}</pre>}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}

export function LoopFacts({ def, kind, own }: { def: LoopDefinition; kind: string; own?: boolean }) {
  const checks = def.steps.filter((s) => s.type === "check");
  const pause = def.pauseAfterBadLaps ?? 2;
  return (
    <>
      {/* On the owner's page the schedule's own box says when it runs. */}
      {(!own || def.runsNote) && (
        <Box label={own ? "Why then" : "Runs"}>
          <p>
            {own ? "" : `${runsText(def)}. `}
            {def.runsNote ?? ""}
          </p>
        </Box>
      )}
      <Box label="Steps">
        <StepList def={def} />
      </Box>
      {checks.length > 0 && (
        <Box label="Human check">
          <p>Asks you only when its rule is true. Otherwise the lap goes on without you.</p>
        </Box>
      )}
      <Box label="KPI">
        <p>
          {def.kpi.name}. {def.kpi.read ? "Zeqqat reads it itself after every lap, so the AI isn’t grading its own work." : "The AI reports it after every lap."}
        </p>
      </Box>
      <Box label="Safety">
        <p>
          Pauses after {pause === 1 ? "a lap that goes" : `${pause} laps in a row that go`} the wrong way or fail{pause === 1 ? "s" : ""}. Every call follows your policies
          {kind === "goal" && def.kpi.target !== undefined ? `, and the loop stops at ${fmtNum(def.kpi.target)}` : ""}.
        </p>
      </Box>
    </>
  );
}

function LoopTab({ l, editHref, schedule }: { l: LoopWithOwner; editHref: string | null; schedule: React.ReactNode }) {
  const vars = Object.entries(l.def.vars ?? {});
  const blanks = varsToSet(l.def);
  const picks = slotsOf(l.def)
    .map((s) => slotKey(s.app, s.instance))
    .filter((k) => l.def.instances?.[k]);
  return (
    <div className="zq-lp-parts">
      {schedule}
      <LoopMap def={l.def} kind={l.kind as "growth"} lap={l.lastLap?.number ?? null} kpi={kpiView(l)} />
      {(vars.length > 0 || picks.length > 0) && (
        <Box label="Your values">
          <dl className="zq-lp-vals">
            {vars.map(([k, v]) => (
              <div key={k}>
                <dt>{l.def.varsAbout?.[k] ?? k}</dt>
                <dd className={v ? undefined : "is-off"}>{v || "Not set yet"}</dd>
              </div>
            ))}
            {picks.map((k) => (
              <div key={k}>
                <dt>{k} runs on</dt>
                <dd>{l.def.instances![k]}</dd>
              </div>
            ))}
          </dl>
          {blanks.length > 0 && <p>{editHref ? <a className="zq-textlink" href={editHref}>Set them</a> : "Someone has to set them"} or let your AI ask you on the first lap.</p>}
        </Box>
      )}
      <LoopFacts def={l.def} kind={l.kind} own />
    </div>
  );
}

function By({ agent, model }: { agent: string | null; model: string | null }) {
  const host = agent ?? model ?? "";
  if (!host) return null;
  return (
    <span className="zq-lp-ai" title={model ?? undefined}>
      <AgentMark host={host} size={16} />
      {agentName(host)}
    </span>
  );
}

const DID: Record<string, string> = { done: "Done", skipped: "Skipped", failed: "Failed", unclear: "Unclear", undone: "Undone", not_undone: "Not undone", working: "Running", not_run: "Not run" };

const CHANGE: Record<LapChange["state"], [string, string]> = {
  done: ["Done", "is-done"],
  failed: ["Failed", "is-failed"],
  blocked: ["Blocked", "is-failed"],
  unclear: ["Unclear", "is-unclear"],
  running: ["Running", ""],
};

// Everything a lap changed in an app: which tool, where, when, what was
// sent and what came back. The same call opens in Activity.
function Changed({ list, orgSlug }: { list: LapChange[]; orgSlug: string }) {
  return (
    <div className="zq-lp-changed">
      <h4>What it changed</h4>
      <ul className="zq-lp-did">
        {list.map((c) => (
          <li key={c.id}>
            <span className={`zq-lp-state ${CHANGE[c.state][1]}`}>{CHANGE[c.state][0]}</span>
            <div>
              <code>{c.tool}</code> in {c.app}
              {c.on ? `, ${c.on}` : ""} <span className="zq-lp-dim"><RelTime iso={c.at} /></span>
              {c.gist && <small>{c.gist}</small>}
              {c.error && <small>{c.error}</small>}
              <details>
                <summary>What was sent and what came back</summary>
                <b className="zq-lp-dim">{c.state === "blocked" ? "Would have sent" : "Sent"}</b>
                <div className="zq-json-box">
                  <JsonView value={c.sent ?? {}} />
                </div>
                {c.got != null && (
                  <>
                    <b className="zq-lp-dim">Came back</b>
                    <div className="zq-json-box">
                      <JsonView value={c.got} />
                    </div>
                  </>
                )}
                <a href={hrefIn({ organizationSlug: orgSlug, workspaceSlug: c.workspaceSlug }, `/activity/call/${c.id}`)}>Open in Activity</a>
              </details>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

async function LapsTab({ l, userId }: { l: LoopWithOwner; userId: string }) {
  const laps = await lapsOf(l.id, 50);
  // The reader sees calls of the workspaces they can open, as in Activity.
  const mine = (await listUserWorkspaces(userId)).filter((w) => w.organizationId === l.organizationId).map((w) => w.workspaceId);
  const changes = await lapChanges(laps.map((x) => x.id), mine);
  const runs = await lapRuns(laps.map((x) => x.id));
  const auto = await autoViews(laps.map((x) => x.id));
  if (laps.length === 0) return <p className="zq-lp-none">No laps yet. Press play on the card and paste the prompt into your AI.</p>;
  return (
    <div className="zq-lp-parts">
      {laps.map((lap, i) => {
        const before = laps.slice(i + 1).find((x) => x.kpiValue !== null);
        const value = lap.kpiValue === null ? null : Number(lap.kpiValue);
        const v = kpiVerdict(l.def.kpi, value, before ? Number(before.kpiValue) : null);
        const did = runs.get(lap.id) ?? [];
        const own = auto.get(lap.id);
        const waits = l.waiting?.lapId === lap.id;
        const late = own && lap.startedAt.getTime() - own.dueAt.getTime() > 10 * 60_000;
        return (
          <article className="zq-lp-box" key={lap.id} id={`lap-${lap.number}`}>
            <div className="zq-lp-laphead">
              <b>Lap {lap.number}</b>
              <RelTime iso={lap.startedAt.toISOString()} />
              <By agent={lap.agent} model={lap.model} />
              {LAP_STATE[lap.status] && <span className={`zq-lp-tag ${lap.status === "running" && !waits ? "is-goal" : "is-warn"}`}>{waits ? "Waiting" : LAP_STATE[lap.status]}</span>}
              {value !== null && (
                <b className={`zq-lp-lapkpi${v === "worse" ? " is-bad" : v === "better" ? " is-good" : ""}`}>
                  {fmtNum(value)}
                  {l.def.kpi.unit ? ` ${l.def.kpi.unit}` : ""}
                </b>
              )}
            </div>
            {lap.summary && <p>{lap.summary}</p>}
            {own && (
              <p className="zq-lp-dim">
                Run by Zeqqat{own.payWith === "none" ? "" : `${lap.model ? ` on ${lap.model}` : ""}, ${own.spent ? dollars(own.spent) : "at no cost"}`}.
                {late && l.schedule ? ` It was due ${atText(own.dueAt, l.schedule.timeZone)} and started late, because Zeqqat was off${own.missed ? `. ${own.missed} more ${own.missed === 1 ? "was" : "were"} missed` : ""}.` : ""}
              </p>
            )}
            {lap.humanCheck?.question && (
              <p>
                Asked: {lap.humanCheck.question} {lap.humanCheck.answer ? <>You said: {lap.humanCheck.answer}</> : <b>Waiting for an answer.</b>}
              </p>
            )}
            {value === null && lap.kpiNote && <p className="zq-lp-dim">{lap.kpiNote}</p>}
            {changes.has(lap.id) && <Changed list={changes.get(lap.id)!} orgSlug={l.owner.slug} />}
            {did.length > 0 && (
              <details>
                <summary>What Zeqqat ran</summary>
                <ul className="zq-lp-did">
                  {did.flatMap((r) =>
                    r.steps.map((s) => (
                      <li key={`${r.stepId}.${s.id}`}>
                        <span className={`zq-lp-state is-${s.state}`}>{DID[s.state]}</span>
                        <span>
                          <code>{s.tool}</code>
                          {s.instance ? ` on ${s.instance}` : ""}
                          {s.state !== "done" && s.state !== "not_run" ? <small>{s.text}</small> : null}
                        </span>
                      </li>
                    )),
                  )}
                </ul>
              </details>
            )}
          </article>
        );
      })}
    </div>
  );
}

async function LessonsTab({ l }: { l: LoopWithOwner }) {
  const lessons = await lessonsOf(l.id, { limit: 100 });
  if (lessons.length === 0) return <p className="zq-lp-none">No lessons yet. After a lap, the AI writes down what the next one should know.</p>;
  return (
    <div className="zq-lp-parts">
      {lessons.map((x) => (
        <LessonCard
          key={x.id}
          title={x.title}
          note={x.note}
          by={
            <>
              <By agent={x.agent} model={x.model} />
              {x.lapNumber ? <span>after lap {x.lapNumber}</span> : null}
              <RelTime iso={x.createdAt.toISOString()} />
            </>
          }
        />
      ))}
    </div>
  );
}

async function VersionsTab({ l }: { l: LoopWithOwner }) {
  const versions = await versionsOf(l.id);
  return (
    <div className="zq-lp-parts">
      {versions.map((v) => (
        <article className="zq-lp-box" key={v.id}>
          <div className="zq-lp-laphead">
            <span className="zq-lp-tag is-v">v{v.version}</span>
            <span className="zq-lp-dim">Made</span>
            <RelTime iso={v.createdAt.toISOString()} />
            <span className="zq-lp-dim">by</span>
            {v.madeByModel ? (
              <>
                <By agent={null} model={v.madeByModel} />
                {v.afterLap ? <span className="zq-lp-dim">after lap {v.afterLap}</span> : null}
              </>
            ) : (
              <span className="zq-lp-ai">
                <OwnerAvatar owner={{ name: v.makerName ?? "Someone", slug: v.makerName ?? "someone", image: v.makerImage, person: true }} size={20} />
                {v.makerName ?? "Someone who left"}
              </span>
            )}
          </div>
          <p>
            <span className="zq-lp-dim">What changed:</span> {v.whatChanged}
          </p>
          {v.why && (
            <p>
              <span className="zq-lp-dim">Why:</span> {v.why}
            </p>
          )}
        </article>
      ))}
    </div>
  );
}

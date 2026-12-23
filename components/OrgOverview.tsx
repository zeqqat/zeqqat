import type { WorkspaceCard } from "../lib/accounts";
import type { RequestCard as Card } from "../lib/activity";
import type { AccountPerson } from "../lib/members";
import type { LapCard, LoopStats } from "../lib/loops/pages";
import type { OverviewApp } from "../lib/org-overview";
import type { TodayStats } from "../lib/overview";
import { NewWorkspaceButton, WorkspaceGrid } from "./AccountPages";
import { ActivityFeed } from "./activity/ActivityFeed";
import { IntegrationMark } from "./Marks";
import { CallsToday, LoopsAndLaps } from "./OverviewTiles";
import { WorkspaceAvatar } from "./PathSwitch";
import type { InstanceChoice } from "./WorkspaceForm";

// The account's Overview (/<username>), the page its members land on:
// today's numbers across its workspaces, what needs a person, the
// workspaces, which workspaces use each app, recent activity and people.
// Built from the org dashboard mockup (v3), with only what the app has.

const MAX_FACES = 4;
// More than this many workspaces go to their own page, behind a link.
const MAX_CARDS = 6;
const MAX_NAMES = 8;

const BROKEN: Record<string, string> = {
  bad_key: "rejects its key",
  signed_out: "needs a new sign-in",
  unreachable: "isn't answering",
  not_dokploy: "isn't answering as Dokploy",
};

export function OrgOverview({
  name,
  slug,
  isOwner,
  accountBase,
  activityBase,
  stats,
  apps,
  cards,
  people,
  loops,
  recent,
  laps,
  newWorkspace,
}: {
  name: string;
  slug: string;
  isOwner: boolean;
  accountBase: string; // /<username>
  activityBase: string | null; // a workspace the viewer can open, for activity links
  stats: TodayStats;
  loops: LoopStats;
  apps: OverviewApp[];
  cards: WorkspaceCard[];
  people: AccountPerson[];
  recent: Card[];
  laps: LapCard[];
  newWorkspace: { instances: InstanceChoice[]; existing: string[] } | null;
}) {
  const activity = activityBase ? `${activityBase}/activity` : null;
  const appHref = (a: OverviewApp) => `${accountBase}/apps?app=${encodeURIComponent(a.slug)}`;

  const needs = apps.flatMap((a) =>
    a.instances
      .filter((i) => i.keyDeleted || (i.status && i.status !== "ok"))
      .map((i) => ({
        key: i.id,
        app: a,
        title: `${a.instances.length > 1 ? `${a.name} ${i.alias}` : a.name} ${i.keyDeleted ? "has no key" : (BROKEN[i.status!] ?? "isn't answering")}`,
        sub: i.workspaceIds.length
          ? `${cards
              .filter((c) => i.workspaceIds.includes(c.id))
              .map((c) => c.name)
              .join(", ")} ${i.workspaceIds.length === 1 ? "uses" : "use"} it`
          : "No workspace uses it",
      })),
  );

  return (
    <div className="zq-ov">
      <div className="zq-ov-hero">
        <span className="zq-ov-av" aria-hidden="true">
          {(name.trim().charAt(0) || "?").toUpperCase()}
        </span>
        <div>
          <h1>{name}</h1>
          <p>@{slug}</p>
        </div>
      </div>

      <div className="zq-stats zq-kpis">
        <Box href={activity}>
          <CallsToday stats={stats} />
        </Box>
        <Tile label="Blocked" n={stats.blockedToday} href={activity} cls={stats.blockedToday ? "is-blocked" : ""}>
          <span className="zq-kpi-ic" aria-hidden="true">
            <svg viewBox="0 0 10 10">
              <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
            </svg>
          </span>
        </Tile>
        <Box href={`${accountBase}/loops`}>
          <LoopsAndLaps {...loops} />
        </Box>
        <Tile label="Apps" n={apps.length} href={`${accountBase}/apps`}>
          <span className="zq-ov-marks" title={apps.map((a) => a.name).join(", ")}>
            {apps.slice(0, 6).map((a) => (
              <IntegrationMark key={a.slug} slug={a.slug} name={a.name} logo={a.logo} size={14} />
            ))}
          </span>
        </Tile>
        <Tile label="Workspaces" n={cards.length} href={`${accountBase}/workspaces`}>
          <span className="zq-ov-marks" title={cards.map((c) => c.name).join(", ")}>
            {cards.slice(0, MAX_FACES).map((c) => (
              <WorkspaceAvatar key={c.id} name={c.name} />
            ))}
          </span>
        </Tile>
        <Tile label="Members" n={people.length} href={`${accountBase}/members`}>
          <span className="zq-kpi-stack" title={people.map((p) => p.name).join(", ")}>
            {people.slice(0, MAX_FACES).map((p) => (
              <Face key={p.userId} p={p} cls="zq-kpi-ag is-person" />
            ))}
            {people.length > MAX_FACES && <span className="zq-kpi-ag is-more">+{people.length - MAX_FACES}</span>}
          </span>
        </Tile>
      </div>

      {needs.length > 0 && (
        <section className="zq-block">
          <div className="zq-block-h">
            <h2 className="zq-block-t">
              Needs you <small className="zq-ov-n">{needs.length}</small>
            </h2>
          </div>
          <div className="zq-ov-box">
            {needs.map((n) => (
              <div key={n.key} className="zq-ov-need">
                <span className="zq-ov-need-ic" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M12 3l9.5 16.5h-19z" />
                    <path d="M12 10v4M12 17.2v.1" />
                  </svg>
                </span>
                <span className="zq-ov-need-t">
                  <b>{n.title}</b>
                  <small>{n.sub}</small>
                </span>
                <a className="zq-action" href={appHref(n.app)}>
                  Check
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="zq-block">
        <div className="zq-block-h">
          <h2 className="zq-block-t">
            Workspaces <small className="zq-ov-n">{cards.length}</small>
          </h2>
          {newWorkspace ? (
            <NewWorkspaceButton account={slug} instances={newWorkspace.instances} existing={newWorkspace.existing} />
          ) : (
            <a className="zq-block-a" href={`${accountBase}/workspaces`}>
              All workspaces
            </a>
          )}
        </div>
        {cards.length ? <WorkspaceGrid cards={cards.slice(0, MAX_CARDS)} /> : <p className="zq-empty">No workspace yet.</p>}
        {cards.length > MAX_CARDS && (
          <a className="zq-ov-rest" href={`${accountBase}/workspaces`}>
            All {cards.length} workspaces
          </a>
        )}
      </section>

      {apps.length > 0 && cards.length > 0 && (
        <section className="zq-block">
          <div className="zq-block-h">
            <h2 className="zq-block-t">Which workspaces use each app</h2>
            <a className="zq-block-a" href={`${accountBase}/apps`}>
              All apps
            </a>
          </div>
          <ul className="zq-ov-box zq-ov-use">
            {apps.map((a) => {
              const used = cards.filter((c) => a.workspaceIds.includes(c.id));
              const every = used.length === cards.length && cards.length > 3;
              return (
                <li key={a.slug}>
                  <a className="zq-ov-use-app" href={appHref(a)}>
                    <IntegrationMark slug={a.slug} name={a.name} logo={a.logo} size={16} />
                    <b>{a.name}</b>
                  </a>
                  <span className="zq-ov-use-ws">
                    {used.length === 0 && <small>No workspace</small>}
                    {every && <small>All {cards.length} workspaces</small>}
                    {!every &&
                      used.slice(0, MAX_NAMES).map((c) => (
                        <span key={c.id} className="zq-ov-use-w">
                          <WorkspaceAvatar name={c.name} />
                          <span>{c.name}</span>
                        </span>
                      ))}
                    {!every && used.length > MAX_NAMES && <a href={appHref(a)}>+{used.length - MAX_NAMES} more</a>}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="zq-ov-note">
            {isOwner ? "Choose the workspaces on an app's page. Which MCP URLs reach it, and with which policy, is set inside each workspace." : "Owners choose which workspaces use an app."}
          </p>
        </section>
      )}

      <div className="zq-ov-cols">
        <section className="zq-block">
          <div className="zq-block-h">
            <h2 className="zq-block-t">Recent activity</h2>
            {activity && (
              <a className="zq-block-a" href={activity}>
                See all
              </a>
            )}
          </div>
          {recent.length + laps.length === 0 || !activityBase ? (
            <p className="zq-empty">No calls yet.</p>
          ) : (
            <ActivityFeed requests={recent} laps={laps} limit={5} base={activityBase} loopsBase={accountBase} />
          )}
        </section>

        <section className="zq-block">
          <div className="zq-block-h">
            <h2 className="zq-block-t">
              People <small className="zq-ov-n">{people.length}</small>
            </h2>
            <a className="zq-block-a" href={`${accountBase}/members`}>
              All members
            </a>
          </div>
          <div className="zq-ov-box">
            {people.slice(0, 8).map((p) => (
              <div key={p.userId} className="zq-ov-person">
                <Face p={p} cls="zq-ov-face" />
                <span className="zq-ov-person-t">
                  {p.name}
                  <small>
                    {p.owner ? "Owner" : "Member"} · {p.owner ? "all workspaces" : p.workspaces.map((w) => w.name).join(", ") || "no workspace yet"}
                  </small>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Tile({ label, n, href, cls, children }: { label: string; n: number; href: string | null; cls?: string; children: React.ReactNode }) {
  return (
    <Box href={href} cls={cls}>
      <span className="zq-kpi-l">{label}</span>
      <span className="zq-kpi-row">
        <span className="zq-stat-n">{n}</span>
        {children}
      </span>
    </Box>
  );
}

function Box({ href, cls = "", children }: { href: string | null; cls?: string; children: React.ReactNode }) {
  const className = `zq-stat zq-kpi${cls ? ` ${cls}` : ""}`;
  return href ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <div className={className}>{children}</div>
  );
}

function Face({ p, cls }: { p: AccountPerson; cls: string }) {
  return (
    <span className={cls} aria-hidden="true">
      {p.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.image} alt="" referrerPolicy="no-referrer" />
      ) : (
        (p.name.trim().charAt(0) || "?").toUpperCase()
      )}
    </span>
  );
}

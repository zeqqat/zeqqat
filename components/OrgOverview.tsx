import type { WorkspaceCard } from "../lib/accounts";
import type { RequestCard as Card } from "../lib/activity";
import type { AccountPerson } from "../lib/members";
import type { OverviewApp } from "../lib/org-overview";
import { NewWorkspaceButton, WorkspaceGrid } from "./AccountPages";
import { RequestCard } from "./activity/RequestCard";
import { IntegrationMark } from "./Marks";
import { WorkspaceAvatar } from "./PathSwitch";
import type { InstanceChoice } from "./WorkspaceForm";

// The account's Overview (/<username>), the page its members land on:
// today's numbers across its workspaces, what needs a person, the
// workspaces, which workspaces use each app, recent activity and people.
// Built from the org dashboard mockup (v3), with only what the app has.

const MAX_FACES = 4;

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
  recent,
  newWorkspace,
}: {
  name: string;
  slug: string;
  isOwner: boolean;
  accountBase: string; // /<username>
  activityBase: string | null; // a workspace the viewer can open, for activity links
  stats: { callsToday: number; blockedToday: number; hourly: number[] };
  apps: OverviewApp[];
  cards: WorkspaceCard[];
  people: AccountPerson[];
  recent: Card[];
  newWorkspace: { instances: InstanceChoice[]; existing: string[] } | null;
}) {
  const peak = Math.max(1, ...stats.hourly);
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

      <div className="zq-stats zq-kpis zq-ov-kpis">
        <Tile label="Calls today" n={stats.callsToday} href={activity}>
          <span className="zq-kpi-spark" role="img" aria-label="Calls per hour today (UTC)">
            {stats.hourly.map((n, h) => (
              <i
                key={h}
                className={n === 0 ? "is-zero" : undefined}
                style={{ height: `${Math.max(8, Math.round((n / peak) * 100))}%` }}
                title={`${String(h).padStart(2, "0")}:00 UTC · ${n} ${n === 1 ? "call" : "calls"}`}
              />
            ))}
          </span>
        </Tile>
        <Tile label="Blocked" n={stats.blockedToday} href={activity} cls={stats.blockedToday ? "is-blocked" : ""}>
          <span className="zq-kpi-ic" aria-hidden="true">
            <svg viewBox="0 0 10 10">
              <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
            </svg>
          </span>
        </Tile>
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
        {cards.length ? <WorkspaceGrid cards={cards} /> : <p className="zq-empty">No workspace yet.</p>}
      </section>

      {apps.length > 0 && cards.length > 0 && (
        <section className="zq-block">
          <div className="zq-block-h">
            <h2 className="zq-block-t">Which workspaces use each app</h2>
            <a className="zq-block-a" href={`${accountBase}/apps`}>
              All apps
            </a>
          </div>
          <div className="zq-ov-box zq-ov-mx-wrap">
            <table className="zq-ov-mx">
              <thead>
                <tr>
                  <th>App</th>
                  {cards.map((c) => (
                    <th key={c.id}>
                      <span className="zq-ov-mx-ws">
                        <WorkspaceAvatar name={c.name} />
                        {c.name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.slug}>
                    <td>
                      <a className="zq-ov-mx-app" href={appHref(a)}>
                        <IntegrationMark slug={a.slug} name={a.name} logo={a.logo} size={16} />
                        <b>{a.name}</b>
                      </a>
                    </td>
                    {cards.map((c) => {
                      const on = a.workspaceIds.includes(c.id);
                      return (
                        <td key={c.id}>
                          <span
                            className={`zq-ov-dot${on ? " is-on" : ""}`}
                            role="img"
                            aria-label={on ? "Yes" : "No"}
                            title={`${a.name} ${on ? "is" : "isn't"} used in ${c.name}`}
                          >
                            {on ? (
                              <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M5 12.5l4.5 4.5L19 7.5" />
                              </svg>
                            ) : null}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
          {recent.length === 0 || !activityBase ? (
            <p className="zq-empty">No calls yet.</p>
          ) : (
            <div className="zq-act-list">
              {recent.map((c) => (
                <RequestCard key={c.id} card={c} linked base={activityBase} />
              ))}
            </div>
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

function Tile({ label, n, href, cls = "", children }: { label: string; n: number; href: string | null; cls?: string; children: React.ReactNode }) {
  const body = (
    <>
      <span className="zq-kpi-l">{label}</span>
      <span className="zq-kpi-row">
        <span className="zq-stat-n">{n}</span>
        {children}
      </span>
    </>
  );
  const className = `zq-stat zq-kpi${cls ? ` ${cls}` : ""}`;
  return href ? (
    <a href={href} className={className}>
      {body}
    </a>
  ) : (
    <div className={className}>{body}</div>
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

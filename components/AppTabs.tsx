import { Card, type InstanceCard } from "./InstanceCards";
import { CallsTab, PersonRow } from "./InstancePage";
import { ToolFinder } from "./Integrations";
import type { InstanceCall, InstancePerson, InstanceUrl } from "../lib/instance-page";
import type { KindCounts, ToolRow } from "../lib/integrations";

// The tabs under one app's card on the Apps page (?app=<slug>), designed
// 2026-12-16 (canvas "Zeqqat app page with tabs v2"): Instances (the
// default), Tools, Calls and Connected. MCP URLs aren't here: an MCP URL
// reaches an instance, not an app, so they stay on each instance's page.
// Tabs are links, so each one loads only what it shows; Tools keeps its
// search and filter in the address too (?q=, ?kinds=).

export type AppTab = "instances" | "tools" | "calls" | "connected";
export const APP_TABS: AppTab[] = ["instances", "tools", "calls", "connected"];
const LABEL: Record<AppTab, string> = { instances: "Instances", tools: "Tools", calls: "Calls", connected: "Connected" };

export function appTab(asked: unknown, tabs: AppTab[]): AppTab {
  return typeof asked === "string" && (tabs as string[]).includes(asked) ? (asked as AppTab) : "instances";
}

export function AppTabs({
  slug,
  tab,
  tabs = APP_TABS,
  cards,
  linkBase,
  addHref,
  tools,
  activity,
  now,
}: {
  slug: string;
  tab: AppTab;
  tabs?: AppTab[];
  cards: InstanceCard[];
  linkBase?: string;
  addHref: string | null;
  tools: { rows: ToolRow[]; total: number; counts: KindCounts; publisher: boolean; publisherSlug: string } | null;
  activity: { urls: InstanceUrl[]; calls: InstanceCall[]; people: InstancePerson[] } | null;
  now: number;
}) {
  const href = (t: AppTab) => `?app=${encodeURIComponent(slug)}${t === "instances" ? "" : `&tab=${t}`}`;
  return (
    <div className="zq-mu-detail">
      <nav className="zq-mu-tabs" aria-label="App">
        {tabs.map((t) => (
          <a key={t} href={href(t)} className={`zq-mu-tab${tab === t ? " is-on" : ""}`} aria-current={tab === t ? "page" : undefined}>
            {LABEL[t]}
          </a>
        ))}
      </nav>

      {tab === "instances" && (
        <div className="zq-di-list" style={{ marginTop: 14 }}>
          {addHref && (
            <a className="zq-mu-addrow zq-ip-addrow" href={addHref}>
              <span aria-hidden="true">+</span>Add an instance
            </a>
          )}
          {cards.map((c) => (
            <Card key={c.id} c={c} linkBase={linkBase} />
          ))}
        </div>
      )}

      {tab === "tools" &&
        (tools ? (
          <div className="zq-in-card" style={{ marginTop: 14 }}>
            <ToolFinder rows={tools.rows} total={tools.total} counts={tools.counts} publisher={tools.publisher} publisherSlug={tools.publisherSlug} />
          </div>
        ) : (
          <p className="zq-empty zq-mu-pad">No tools listed for this app yet.</p>
        ))}

      {tab === "calls" && activity && <CallsTab calls={activity.calls} urls={activity.urls} period="month" now={now} />}

      {tab === "connected" &&
        activity &&
        (activity.people.length === 0 ? (
          <p className="zq-empty zq-mu-pad">No one has connected through an MCP URL that reaches this app yet.</p>
        ) : (
          <div className="zq-mu-panel zq-ip-people">
            {activity.people.map((p) => (
              <PersonRow key={p.userId} p={p} now={now} />
            ))}
          </div>
        ))}
    </div>
  );
}

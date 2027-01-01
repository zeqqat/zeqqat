"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AGENTS, claudeInstallLink, cursorInstallLink, geminiInstallLink, type AgentKey } from "../lib/agents";
import { InfoBubble } from "./activity/InfoBubble";
import { Modal } from "./AccountPages";
import { AgentPanel } from "./AgentPanel";
import { ConnectPrompt } from "./AgentPicker";
import { Avatar } from "./InstancePage";
import { AgentMark, agentName } from "./Marks";
import { CopyIcon, Icon, PeriodPick, Spark, urlSeries, type Period } from "./McpUrls";

// The Agents pages: the list (<ws>/agents and /<username>/agents), one
// agent's card (<ws>/agents/<id>) and the connect page. An agent is one
// person's agent signed in through one MCP URL (lib/agent-list.ts).

export type AgentCardItem = {
  id: string;
  href: string;
  host: string;
  person: { userId: string; name: string; username: string | null; image: string | null };
  url: { id: string; name: string; shortId: string; prefix: string };
  workspace: { name: string };
  since: string;
  lastCall: string | null;
  stale: boolean;
  usage: { days: number[]; hours: number[] };
  // An app that runs other agents (lib/harness.ts), and the ones it runs.
  harness: boolean;
  inside: { app: string; usage: { days: number[]; hours: number[] } }[];
};

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const fmt = (n: number) => n.toLocaleString("en-US");

function ago(iso: string) {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// The agent's name with a faint amber line under it when it works from an
// old Zeqqat tool list; a click says what to do in one line.
function AgentName({ host, stale }: { host: string; stale: boolean }) {
  const [open, setOpen] = useState(false);
  const name = agentName(host);
  if (!stale) return <b className="zq-ag-name">{name}</b>;
  return (
    <span className="zq-ag-stale-w">
      <button
        type="button"
        className="zq-ag-name is-stale"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {name}
      </button>
      {open && (
        <span className="zq-ag-tip" role="tooltip">
          Old tool list. Reconnect Zeqqat in {name} to get the new tools.
        </span>
      )}
    </span>
  );
}

// One agent: the owner's avatar, and beside it three lines: name and
// @username ("you" pill on your own), the MCP URL, then the agent with its
// calls on the right. Nothing sits right of the first two lines. Everyone
// sees the same card; members just see only their own agents. Under an app
// that runs other agents, each of them has a line with its own calls. The period
// switch changes only this card. On a narrow card the number itself opens
// the switch ("Calls today", "Calls this week"...) and "this week" goes.
export function AgentCard({
  item,
  period,
  onPeriod,
  showWorkspace = false,
  linked = true,
  viewerId,
}: {
  item: AgentCardItem;
  period: Period;
  onPeriod: (p: Period) => void;
  showWorkspace?: boolean;
  linked?: boolean;
  viewerId: string;
}) {
  const router = useRouter();
  const values = urlSeries(item.usage, period);
  const total = fmt(sum(values));
  const link = linked
    ? {
        role: "link",
        tabIndex: 0,
        "aria-label": `${agentName(item.host)}, ${item.person.name}, ${item.url.name}/${item.url.shortId}`,
        onClick: () => router.push(item.href),
        onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
          if (e.key === "Enter" && e.target === e.currentTarget) router.push(item.href);
        },
      }
    : {};
  return (
    <div className={`zq-mu-card zq-ag-card${linked ? "" : " is-static"}`} {...link}>
      <Avatar p={{ id: item.person.userId, name: item.person.name, image: item.person.image }} className="zq-mu-av zq-ag-av" />
      <div className="zq-ag-col">
        <div className="zq-ag-line zq-ag-nm">
          <b>{item.person.name}</b>
          {item.person.username && <span className="zq-ag-un">@{item.person.username}</span>}
          {item.person.userId === viewerId && <span className="zq-acc-you">you</span>}
        </div>
        <div className="zq-ag-line zq-ag-via" title={`${item.url.prefix}${item.url.name}/${item.url.shortId}`}>
          <Icon name="link" />
          <code>
            {item.url.name}/{item.url.shortId}
          </code>
          {showWorkspace && <span className="zq-ag-ws">{item.workspace.name}</span>}
        </div>
        <div className="zq-ag-row">
          <span className="zq-ag-who">
            <span className="zq-ag-logo">
              <AgentMark host={item.host} size={16} />
            </span>
            <AgentName host={item.host} stale={item.stale} />
          </span>
          <span className="zq-ag-use">
            <Spark values={values} label={`Calls ${period}`} />
            <span className="zq-ag-wide">
              <b>{total}</b>
              <PeriodPick value={period} onChange={onPeriod} />
            </span>
            <PeriodPick className="zq-ag-narrow" value={period} onChange={onPeriod} trigger={<b>{total}</b>} prefix="Calls " />
          </span>
        </div>
        {item.inside.length > 0 && (
          <ul className="zq-ag-in" aria-label={`Agents in ${agentName(item.host)}`}>
            {item.inside.map((x) => {
              const n = sum(urlSeries(x.usage, period));
              return (
                <li key={x.app}>
                  <span className="zq-ag-logo">
                    <AgentMark host={x.app} size={14} />
                  </span>
                  <span className="zq-ag-in-n">{agentName(x.app)}</span>
                  <span className={`zq-ag-in-c${n === 0 ? " is-none" : ""}`}>
                    {fmt(n)} {n === 1 ? "call" : "calls"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {item.harness && item.inside.length === 0 && (
          <p className="zq-ag-in-none">Each agent in {agentName(item.host)} shows here once you start a chat with it.</p>
        )}
      </div>
    </div>
  );
}

export function AgentList({
  items,
  connectHref,
  showWorkspace = false,
  empty,
  viewerId,
}: {
  items: AgentCardItem[];
  viewerId: string;
  connectHref: string | null;
  showWorkspace?: boolean;
  empty: string;
}) {
  const [own, setOwn] = useState<Record<string, Period>>({});
  return (
    <div>
      <div className="zq-acc-head">
        <div className="zq-acc-count">
          <span className="zq-acc-count-n">{items.length}</span>
          <span className="zq-acc-count-l">{items.length === 1 ? "agent" : "agents"}</span>
        </div>
        <span className="zq-mu-head-r">
          {connectHref && (
            <a className="zq-action zq-action-primary" href={connectHref}>
              Connect an agent
            </a>
          )}
          <InfoBubble title="Agents" inline>
            Claude, ChatGPT, Cursor and the others, signed in to Zeqqat through an MCP URL. The same agent on two MCP URLs shows
            twice, because each URL gives it different access. T3 Code signs in once for the agents it runs, so they show under
            its name. An agent set up in its own settings signs in by itself and has its own card.
          </InfoBubble>
        </span>
      </div>
      {items.length === 0 ? (
        <p className="zq-empty" style={{ marginTop: 16 }}>
          {empty}
        </p>
      ) : (
        <div className="zq-mu-list">
          {items.map((item) => (
            <AgentCard
              key={item.id}
              item={item}
              period={own[item.id] ?? "week"}
              onPeriod={(p) => setOwn((o) => ({ ...o, [item.id]: p }))}
              showWorkspace={showWorkspace}
              viewerId={viewerId}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function AgentHeadCard({ item, viewerId }: { item: AgentCardItem; viewerId: string }) {
  const [period, setPeriod] = useState<Period>("week");
  return (
    <div className="zq-mu-list is-one">
      <AgentCard item={item} period={period} onPeriod={setPeriod} linked={false} viewerId={viewerId} />
    </div>
  );
}

// ---------- Connect ----------

export type ConnectUrl = { isPublic?: boolean; id: string; url: string; name: string; shortId: string; prefix: string; workspace: string };

function UrlPicker({ options, value, onChange, showWorkspace }: { options: ConnectUrl[]; value: string; onChange: (id: string) => void; showWorkspace: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const cur = options.find((o) => o.id === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const many = options.length > 1;
  return (
    <div className="zq-ag-pick" ref={ref}>
      <div className="zq-mu-l1">
        <code className="zq-mu-url">
          <span className="zq-mu-host">
            {cur.prefix.split(/(?<=\/)/).map((part, i) => (
              <span key={i}>
                {part}
                <wbr />
              </span>
            ))}
          </span>
          {cur.name}/<wbr />
          {cur.shortId}
        </code>
        <CopyIcon text={cur.url} />
        {many && (
          <button type="button" className="zq-ag-pick-b" aria-haspopup="menu" aria-expanded={open} aria-label="Pick another MCP URL" title="Pick another MCP URL" onClick={() => setOpen((v) => !v)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        )}
      </div>
      {open && (
        <div className="zq-ag-pick-m" role="menu">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="menuitemradio"
              aria-checked={o.id === cur.id}
              className={o.id === cur.id ? "on" : undefined}
              onClick={() => {
                onChange(o.id);
                setOpen(false);
              }}
            >
              <code>
                {o.name}/{o.shortId}
              </code>
              {showWorkspace && <span className="zq-ag-ws">{o.workspace}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TileLogo({ name, logo, mono }: { name?: string; logo: string | null; mono: boolean }) {
  if (!logo && name)
    return (
      <span className="zq-ag-tile-mark">
        <AgentMark host={name} size={36} />
      </span>
    );
  if (!logo)
    return (
      <span className="zq-ag-tile-logo is-plus" aria-hidden="true">
        +
      </span>
    );
  if (!mono)
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="zq-ag-tile-logo" src={logo} alt="" aria-hidden="true" />;
  return <span className="zq-ag-tile-logo is-mono" style={{ WebkitMaskImage: `url(${logo})`, maskImage: `url(${logo})` }} aria-hidden="true" />;
}

const KNOWN = new Set(AGENTS.filter((a) => a.key !== "other").map((a) => a.name));

// The connect page: which MCP URL (when there's a choice), then a tile per
// agent. A tile opens its steps; agents already signed in through the
// chosen URL carry a tick, and can be connected again through another URL.
export function ConnectAgents({
  options,
  connected,
  initial,
  showWorkspace,
}: {
  options: ConnectUrl[];
  connected: Record<string, string[]>;
  initial: string;
  showWorkspace: boolean;
}) {
  const [urlId, setUrlId] = useState(initial);
  const [open, setOpen] = useState<{ key: AgentKey; name: string } | null>(null);
  const cur = options.find((o) => o.id === urlId) ?? options[0];
  const hosts = connected[cur.id] ?? [];
  const names = new Set(hosts.map(agentName));
  // Agents connected through this URL that have no tile of their own get
  // one, with their logo and name, before "Another agent" (which is never
  // ticked: it isn't an agent).
  const extra = [...new Map(hosts.filter((h) => !KNOWN.has(agentName(h))).map((h) => [agentName(h), h])).values()];
  const agent = open ? AGENTS.find((a) => a.key === open.key) : undefined;
  const links: Partial<Record<AgentKey, string>> = { claude: claudeInstallLink(cur.url), cursor: cursorInstallLink(cur.url), gemini: geminiInstallLink(cur.url) };
  const tick = (
    <span className="zq-ag-tick" title={`Connected with ${cur.name}/${cur.shortId}`} aria-label="Connected">
      <Icon name="done" />
    </span>
  );

  return (
    <div className="zq-ag-connect">
      <UrlPicker options={options} value={cur.id} onChange={setUrlId} showWorkspace={showWorkspace} />
      {!cur.isPublic && <ConnectPrompt mcpUrl={cur.url} />}
      <div className="zq-ag-grid">
        {AGENTS.filter((a) => a.key !== "other").map((a) => {
          const on = names.has(a.name);
          return (
            <button key={a.key} type="button" className={`zq-ag-tile${on ? " is-on" : ""}`} onClick={() => setOpen({ key: a.key, name: a.name })}>
              {on && tick}
              <TileLogo name={a.name} logo={a.logo} mono={a.mono} />
              <span className="zq-ag-tile-n">{a.name}</span>
            </button>
          );
        })}
        {extra.map((h) => (
          <button key={h} type="button" className="zq-ag-tile is-on" onClick={() => setOpen({ key: "other", name: agentName(h) })}>
            {tick}
            <span className="zq-ag-tile-mark">
              <AgentMark host={h} size={36} />
            </span>
            <span className="zq-ag-tile-n">{agentName(h)}</span>
          </button>
        ))}
        {(() => {
          const a = AGENTS.find((x) => x.key === "other")!;
          return (
            <button type="button" className="zq-ag-tile" onClick={() => setOpen({ key: "other", name: a.name })}>
              <TileLogo logo={a.logo} mono={a.mono} />
              <span className="zq-ag-tile-n">{a.name}</span>
            </button>
          );
        })()}
      </div>
      {agent && (
        <Modal title={`Connect ${open?.key === "other" && open.name !== agent.name ? open.name : agent.name}`} onClose={() => setOpen(null)}>
          {links[agent.key] && (
            <a className="zq-action zq-action-primary zq-ag-open" href={links[agent.key]} target={agent.key === "cursor" ? undefined : "_blank"} rel="noreferrer">
              Open {agent.name} ↗
            </a>
          )}
          <AgentPanel agent={agent.key} mcpUrl={cur.url} urlId={cur.id} />
        </Modal>
      )}
    </div>
  );
}

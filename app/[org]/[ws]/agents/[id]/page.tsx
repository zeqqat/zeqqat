import { notFound } from "next/navigation";
import { CrumbLast } from "../../../../../components/AppShell";
import { AgentHeadCard } from "../../../../../components/Agents";
import { RequestCard } from "../../../../../components/activity/RequestCard";
import { agentName } from "../../../../../components/Marks";
import { ManageRow } from "../../../../../components/McpUrlPage";
import { listRequests } from "../../../../../lib/activity";
import { disconnectAgentAction } from "../../../../../lib/actions/agents";
import { inArray } from "drizzle-orm";
import { db } from "../../../../../db";
import { user as userTable } from "../../../../../db/schema";
import { getAgent } from "../../../../../lib/agent-list";
import { agentEvents, signInEnds } from "../../../../../lib/agent-live";
import { onlyWording, toolListState } from "../../../../../lib/tools-changed";
import { here, requireWorkspace } from "../../../../../lib/guard";
import { toCardItem } from "../card-item";

type Tab = "calls" | "tools" | "history" | "manage";

function day(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function when(d: Date) {
  return `${day(d.toISOString())}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC`;
}

function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

// What part of a tool changed, in plain words.
const PART: Record<string, string> = { description: "description", inputs: "inputs", outputs: "outputs", title: "title or hints" };

function Row({ title, value }: { title: string; value: React.ReactNode }) {
  return (
    <div className="zq-mu-mrow">
      <div className="zq-mu-mrow-h">
        <span className="zq-mu-mrow-t">
          <b>{title}</b>
          <small>{value}</small>
        </span>
      </div>
    </div>
  );
}

// One agent (one person's agent on one MCP URL): the same card as the list,
// then Calls (its requests, as on Activity) and Manage.
export default async function AgentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const base = await here();
  const { user, ws } = await requireWorkspace();
  const { id } = await params;
  const { tab: asked } = await searchParams;
  const agent = await getAgent(user.id, ws, id);
  if (!agent) notFound();
  const tab: Tab = asked === "manage" || asked === "tools" || asked === "history" ? asked : "calls";
  const href = (t: Tab) => `${base}/agents/${agent.id}${t === "calls" ? "" : `?tab=${t}`}`;
  const mine = agent.person.userId === user.id;
  const name = agentName(agent.host);

  const cards =
    tab === "calls"
      ? await listRequests(
          { userId: user.id, ws },
          { limit: 100, userId: agent.person.userId, agentClientIds: agent.oauthClientIds, connectionIds: [agent.url.id] },
        )
      : [];
  const tools = tab === "tools" ? await toolListState(agent.url.id, agent.person.userId, agent.oauthClientIds) : null;
  const events = tab === "history" ? await agentEvents(agent.grantIds) : [];
  const names =
    events.length > 0
      ? await db
          .select({ id: userTable.id, name: userTable.name })
          .from(userTable)
          .where(inArray(userTable.id, [...new Set(events.map((e) => e.byUserId).filter((x): x is string => !!x))].concat([agent.person.userId])))
      : [];
  const ends = tab === "manage" ? await signInEnds(agent.grantIds) : null;

  return (
    <div className="zq-mu-page">
      <CrumbLast text={`${name} · ${agent.url.name}/${agent.url.shortId}`} />
      <AgentHeadCard item={toCardItem(agent, ws.organizationSlug)} viewerId={user.id} />
      <div className="zq-mu-detail">
        <nav className="zq-mu-tabs" aria-label="Agent">
          {(
            [
              ["calls", "Calls"],
              ["tools", "Tools"],
              ["history", "History"],
              ["manage", "Manage"],
            ] as const
          ).map(([t, label]) => (
            <a key={t} href={href(t)} className={`zq-mu-tab${tab === t ? " is-on" : ""}`} aria-current={tab === t ? "page" : undefined}>
              {label}
            </a>
          ))}
        </nav>

        {tab === "calls" &&
          (cards.length === 0 ? (
            <p className="zq-empty zq-mu-pad">No calls through this MCP URL yet.</p>
          ) : (
            <div className="zq-act-list" style={{ marginTop: 14 }}>
              {cards.map((c) => (
                <RequestCard key={c.id} card={c} linked base={base} />
              ))}
            </div>
          ))}

        {tab === "tools" &&
          (!tools ? (
            <p className="zq-empty zq-mu-pad">Zeqqat hasn&apos;t seen {name} get its tool list yet.</p>
          ) : (
            <div className="zq-mu-panel">
              <Row
                title={tools.behind ? "Old tool list" : "Up to date"}
                value={
                  tools.behind
                    ? tools.diff && onlyWording(tools.diff)
                      ? `${name} has ${tools.seenVersion ? `the tool list from v${tools.seenVersion}` : "an older tool list"}. Zeqqat is on v${tools.currentVersion}. Only descriptions changed, so every tool ${name} has still works. Reconnecting can wait.`
                      : `${name} has ${tools.seenVersion ? `the tool list from v${tools.seenVersion}` : "an older tool list"}. Zeqqat is on v${tools.currentVersion}. Reconnect Zeqqat in ${name} to get the new tools.`
                    : `${name} has the tool list from v${tools.currentVersion}, the newest.`
                }
              />
              {tools.behind && !tools.diff && <Row title="What changed" value={`Zeqqat didn't keep the list ${name} has, so it can't say. Reconnecting gets the new one.`} />}
              {tools.diff && tools.diff.added.length > 0 && <Row title="New tools" value={tools.diff.added.join(", ")} />}
              {tools.diff && tools.diff.removed.length > 0 && <Row title="Removed tools" value={tools.diff.removed.join(", ")} />}
              {tools.diff &&
                tools.diff.changed.map((c) => <Row key={c.name} title={c.name} value={`Changed: ${c.parts.map((p) => PART[p] ?? p).join(", ")}`} />)}
              {!tools.behind && <Row title="Tools" value={tools.current.join(", ")} />}
            </div>
          ))}

        {tab === "history" &&
          (events.length === 0 ? (
            <p className="zq-empty zq-mu-pad">Nothing recorded yet. Zeqqat started keeping this on Nov 30, 2026.</p>
          ) : (
            <div className="zq-mu-panel">
              {events.map((e) => {
                const by = names.find((n) => n.id === e.byUserId)?.name;
                const ver = (e.detail as { version?: string } | null)?.version;
                const text =
                  e.kind === "connected"
                    ? `Connected${by ? ` by ${by}` : ""}`
                    : e.kind === "reconnected"
                      ? `Reconnected${by ? ` by ${by}` : ""}`
                      : e.kind === "tools"
                        ? `Got a new tool list${ver ? ` (v${ver})` : ""}`
                        : `Disconnected${by ? ` by ${by}` : ""}`;
                return <Row key={e.id} title={text} value={when(e.at)} />;
              })}
            </div>
          ))}

        {tab === "manage" && (
          <div className="zq-mu-panel">
            <div className="zq-mu-mrow">
              <div className="zq-mu-mrow-h">
                <span className="zq-mu-mrow-t">
                  <b>Connected</b>
                  <small>
                    {day(agent.since)}
                    {!mine && <> by {agent.person.name}</>}
                  </small>
                </span>
              </div>
            </div>
            <div className="zq-mu-mrow">
              <div className="zq-mu-mrow-h">
                <span className="zq-mu-mrow-t">
                  <b>MCP URL</b>
                  <small>
                    <a className="zq-textlink" href={`${base}/mcp-urls/${agent.url.id}`}>
                      {agent.url.url}
                    </a>
                  </small>
                </span>
              </div>
            </div>
            <Row title="Last seen" value={agent.lastSeen ? `${ago(agent.lastSeen)}. An estimate: an agent only shows up when someone uses it` : "Not yet"} />
            <Row
              title="Sign-in"
              value={
                ends
                  ? `Renews each time ${name} uses Zeqqat. If it isn't used before ${day(ends.toISOString())}, the sign-in runs out and ${name} counts as disconnected`
                  : "Ran out"
              }
            />
            {agent.inside.length > 0 && (
              <Row title="Agents in it" value={`${agent.inside.map((x) => `${agentName(x.app)}${x.version ? ` ${x.version}` : ""}`).join(", ")}. The name is what each agent says it is`} />
            )}
            {agent.inside.length === 0 && (agent.app.name || agent.app.protocol) && (
              <Row
                title="App"
                value={[agent.app.name && `${agent.app.name}${agent.app.version ? ` ${agent.app.version}` : ""}`, agent.app.protocol && `MCP ${agent.app.protocol}`].filter(Boolean).join(" · ")}
              />
            )}
            <div className="zq-mu-mrow">
              <div className="zq-mu-mrow-h">
                <span className="zq-mu-mrow-t">
                  <b>Known as</b>
                  <small>{agent.clientId.startsWith("https://") ? agent.clientId : `${agent.host} (registered with Zeqqat)`}</small>
                </span>
              </div>
            </div>
            <ManageRow
              title="Disconnect"
              value={agent.harness ? `Signs ${name} and every agent in it out of this MCP URL. Their next call is refused` : `Signs ${name} out of this MCP URL. Its next call is refused`}
              button="Disconnect"
              submit={`Disconnect ${name}`}
              formId="ag-disconnect"
              danger
            >
              <form action={disconnectAgentAction} id="ag-disconnect">
                <input type="hidden" name="agent_id" value={agent.id} />
              </form>
            </ManageRow>
          </div>
        )}
      </div>
    </div>
  );
}

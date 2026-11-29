import { notFound } from "next/navigation";
import { CrumbLast } from "../../../../../components/AppShell";
import { AgentHeadCard } from "../../../../../components/Agents";
import { RequestCard } from "../../../../../components/activity/RequestCard";
import { agentName } from "../../../../../components/Marks";
import { ManageRow } from "../../../../../components/McpUrlPage";
import { listRequests } from "../../../../../lib/activity";
import { disconnectAgentAction } from "../../../../../lib/actions/agents";
import { getAgent } from "../../../../../lib/agent-list";
import { here, requireWorkspace } from "../../../../../lib/guard";
import { toCardItem } from "../card-item";

type Tab = "calls" | "manage";

function day(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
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
  const tab: Tab = asked === "manage" ? "manage" : "calls";
  const href = (t: Tab) => `${base}/agents/${agent.id}${t === "calls" ? "" : `?tab=${t}`}`;
  const admin = ws.wsRole === "admin";
  const mine = agent.person.userId === user.id;
  const name = agentName(agent.host);

  const cards =
    tab === "calls"
      ? await listRequests(
          { userId: user.id, ws },
          { limit: 100, userId: agent.person.userId, agentClientIds: [agent.oauthClientId], connectionIds: [agent.url.id] },
        )
      : [];

  return (
    <div className="zq-mu-page">
      <CrumbLast text={`${name} · ${agent.url.name}/${agent.url.shortId}`} />
      <AgentHeadCard item={toCardItem(agent, ws.organizationSlug)} showPerson={admin} viewerId={user.id} />
      <div className="zq-mu-detail">
        <nav className="zq-mu-tabs" aria-label="Agent">
          {(
            [
              ["calls", "Calls"],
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
              value={`Signs ${name} out of this MCP URL. Its next call is refused`}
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

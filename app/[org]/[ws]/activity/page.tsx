import { cookies } from "next/headers";
import { ActivityFilters } from "../../../../components/activity/ActivityFilters";
import { CallsChart } from "../../../../components/activity/CallsChart";
import { RequestCard } from "../../../../components/activity/RequestCard";
import { agentName } from "../../../../components/Marks";
import { activityFacets, listRequests } from "../../../../lib/activity";
import { CHART_COOKIE, parseActivityFilter } from "../../../../lib/activity-format";
import { here, requireWorkspace } from "../../../../lib/guard";
import { getHourlyCallsToday, startOfToday } from "../../../../lib/overview";

type Params = { person?: string; when?: string; show?: string; type?: string; status?: string; agent?: string; url?: string; chat?: string };
const list = (v?: string) => (v ?? "").split(",").filter(Boolean);
const STATUS = new Set(["blocked", "error", "hidden"]);

// The day's calls per hour lead the page (the eye hides the chart and the
// choice sticks), then the filter row, then the request cards. Filters live
// in the address (components/activity/ActivityFilters.tsx). ?when=today and
// ?show=blocked|redacted are what the overview tiles open, so the list is
// exactly what the tile counted.
export default async function ActivityPage({ searchParams }: { searchParams: Promise<Params> }) {
  const base = await here();
  const { user, ws } = await requireWorkspace();
  const params = await searchParams;
  const filter = parseActivityFilter(params);
  const viewer = { userId: user.id, ws };

  const facets = await activityFacets(viewer, agentName);
  const agents = list(params.agent);
  const agentClientIds = agents.flatMap((n) => facets.agents.find((a) => a.name === n)?.clientIds ?? ["00000000-0000-0000-0000-000000000000"]);
  const type = params.type === "calls" || params.type === "lookups" ? params.type : null;

  const [cards, hourly] = await Promise.all([
    listRequests(viewer, {
      limit: 100,
      people: list(params.person),
      since: filter.today ? startOfToday() : undefined,
      show: filter.show,
      type,
      statuses: list(params.status).filter((s) => STATUS.has(s)) as ("blocked" | "error" | "hidden")[],
      agentClientIds: agents.length ? agentClientIds : undefined,
      connectionIds: list(params.url).filter((u) => /^[0-9a-f-]{36}$/.test(u)),
      chat: params.chat && /^zqc_[A-Za-z0-9_-]{16,40}$/.test(params.chat) ? params.chat : null,
    }),
    getHourlyCallsToday(ws.workspaceId),
  ]);
  const chartHidden = (await cookies()).get(CHART_COOKIE)?.value === "hidden";
  const filtered = Boolean(filter.today || filter.show || type || params.status || params.agent || params.url || params.person || params.chat);

  return (
    <div>
      <CallsChart hourly={hourly} dayStart={startOfToday().toISOString()} initialHidden={chartHidden} />
      <ActivityFilters choices={{ agents: facets.agents.map(({ name, host }) => ({ name, host })), people: facets.people, urls: facets.urls }} />
      {cards.length === 0 ? (
        <p className="zq-empty">
          {filtered
            ? "Nothing matches these filters."
            : "Activity starts with the first thing someone asks their agent to do."}
        </p>
      ) : (
        <div className="zq-act-list">
          {cards.map((c) => (
            <RequestCard key={c.id} card={c} linked base={base} />
          ))}
        </div>
      )}
    </div>
  );
}

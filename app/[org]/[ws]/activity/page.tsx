import { cookies } from "next/headers";
import { ActivityFilters } from "../../../../components/activity/ActivityFilters";
import { CallsChart } from "../../../../components/activity/CallsChart";
import { ActivityFeed } from "../../../../components/activity/ActivityFeed";
import { agentName } from "../../../../components/Marks";
import { activityFacets, listRequests, onlyVisible, userIdsOf, visibleWorkspaceIds } from "../../../../lib/activity";
import { appEvents } from "../../../../lib/app-events";
import { deletedWorkspaces } from "../../../../lib/deleted-workspaces";
import { CHART_COOKIE, parseActivityFilter } from "../../../../lib/activity-format";
import { here, requireWorkspace } from "../../../../lib/guard";
import { recentLaps } from "../../../../lib/loops/pages";
import { getHourlyCallsToday, startOfToday } from "../../../../lib/overview";

type Params = { person?: string; when?: string; show?: string; type?: string; status?: string; agent?: string; url?: string; chat?: string; workspace?: string };
const list = (v?: string) => (v ?? "").split(",").filter(Boolean);
const LIMIT = 100;
const STATUS = new Set(["blocked", "error", "hidden"]);

// The day's calls per hour lead the page (the eye hides the chart and the
// choice sticks), then the filter row, then the request cards. Filters live
// in the address (components/activity/ActivityFilters.tsx). ?when=today and
// ?show=blocked|redacted are what the overview tiles open, so the list is
// exactly what the tile counted. Loop laps sit among the requests unless a
// filter that only fits calls is on (the tiles', a status, a chat).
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

  const people = list(params.person);
  const connectionIds = list(params.url).filter((u) => /^[0-9a-f-]{36}$/.test(u));
  const workspaceIds = list(params.workspace).filter((u) => /^[0-9a-f-]{36}$/.test(u));
  const inView = workspaceIds.length ? await onlyVisible(viewer, workspaceIds) : await visibleWorkspaceIds(viewer);
  const onlyLaps = params.type === "laps";
  const withLaps = onlyLaps || (!type && !filter.today && !filter.show && !params.status && !params.chat);
  // Connecting and disconnecting apps is done by people, in the dashboard:
  // filters about agents, MCP URLs, calls or loops leave it out.
  const withApps = withLaps && !onlyLaps && !agents.length && !connectionIds.length;
  const userIds = people.length ? await userIdsOf(people) : undefined;
  const [cards, laps, apps, deleted, hourly] = await Promise.all([
    onlyLaps ? [] : listRequests(viewer, {
      limit: LIMIT,
      people,
      since: filter.today ? startOfToday() : undefined,
      show: filter.show,
      type,
      statuses: list(params.status).filter((s) => STATUS.has(s)) as ("blocked" | "error" | "hidden")[],
      agentClientIds: agents.length ? agentClientIds : undefined,
      connectionIds,
      workspaceIds,
      chat: params.chat && /^zqc_[A-Za-z0-9_-]{16,40}$/.test(params.chat) ? params.chat : null,
    }),
    withLaps
      ? recentLaps(inView, {
          limit: LIMIT,
          userIds,
          agentClientIds: agents.length ? agentClientIds : undefined,
          connectionIds,
          since: filter.today ? startOfToday() : undefined,
        })
      : [],
    withApps
      ? appEvents(inView, {
          limit: LIMIT,
          userIds,
          since: filter.today ? startOfToday() : undefined,
        })
      : [],
    withApps && ws.orgRole === "owner"
      ? deletedWorkspaces(ws.organizationId).then((all) => all.filter((w) => inView.includes(w.id) && (!userIds || (w.byUserId !== null && userIds.includes(w.byUserId)))))
      : [],
    getHourlyCallsToday(ws.workspaceId),
  ]);
  const chartHidden = (await cookies()).get(CHART_COOKIE)?.value === "hidden";
  const filtered = Boolean(filter.today || filter.show || type || onlyLaps || params.status || params.agent || params.url || params.person || params.chat || params.workspace);

  return (
    <div>
      <CallsChart hourly={hourly} dayStart={startOfToday().toISOString()} initialHidden={chartHidden} />
      <ActivityFilters choices={{ agents: facets.agents.map(({ name, host }) => ({ name, host })), people: facets.people, urls: facets.urls, deleted: facets.deleted }} />
      {cards.length + laps.length + apps.length + deleted.length === 0 ? (
        <p className="zq-empty">
          {filtered
            ? "Nothing matches these filters."
            : "Activity starts with the first thing someone asks their agent to do."}
        </p>
      ) : (
        <ActivityFeed requests={cards} laps={laps} apps={apps} deleted={deleted} limit={LIMIT} base={base} />
      )}
    </div>
  );
}

import type { AgentCardItem } from "../../../../components/Agents";
import type { AgentItem } from "../../../../lib/agent-list";
import { wsBase } from "../../../../lib/paths";

// What the client card needs, with its page's address (in the agent's own
// workspace, so the account level's list opens the right one).
export function toCardItem(i: AgentItem, orgSlug: string): AgentCardItem {
  return {
    id: i.id,
    href: `${wsBase(orgSlug, i.workspace.slug)}/agents/${i.id}`,
    host: i.host,
    person: i.person,
    url: { id: i.url.id, name: i.url.name, shortId: i.url.shortId, prefix: i.url.prefix },
    workspace: { name: i.workspace.name },
    since: i.since,
    lastCall: i.lastCall,
    stale: i.stale,
    usage: i.usage,
    harness: i.harness,
    inside: i.inside.map((x) => ({ app: x.app, usage: x.usage })),
  };
}

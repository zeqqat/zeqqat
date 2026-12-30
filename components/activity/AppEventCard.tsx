import type { AppEvent } from "../../lib/app-events";
import { Avatar } from "./Parts";
import { Pills } from "./Pills";
import { Day, RelTime } from "./Time";

const WORD: Record<AppEvent["what"], string> = { connected: "Connected", reconnected: "Reconnected", disconnected: "Disconnected" };

// An app connected to or disconnected from Zeqqat, among the requests in
// Activity. Its pill opens the instance's page, which a disconnected one keeps.
export function AppEventCard({ event: e, base }: { event: AppEvent; base: string }) {
  return (
    <div className="zq-rc">
      <Avatar person={e.person} />
      <div className="zq-rc-body">
        <div className="zq-rc-top">
          <b>{e.person?.name ?? "Someone"}</b>
          {e.person?.username && <span className="zq-rc-handle">@{e.person.username}</span>}
          <span className="zq-rc-sep">·</span>
          <RelTime iso={e.at} />
        </div>
        <p className="zq-rc-req">
          {WORD[e.what]} {e.app.name} on <Day iso={e.at} />
        </p>
        <Pills instances={[{ key: e.id, label: e.alias, calls: 0, href: `${base}/apps/${e.instanceId}`, app: e.app }]} urls={[]} />
      </div>
    </div>
  );
}

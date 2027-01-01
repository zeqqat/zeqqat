import type { DeletedWorkspace } from "../../lib/deleted-workspaces";
import { Avatar } from "./Parts";
import { Day, RelTime } from "./Time";

// A deleted workspace, among the requests in Activity: who deleted it, and
// until when what it did can still be seen here. Its pill shows only that.
export function WorkspaceEventCard({ event: e, base }: { event: DeletedWorkspace; base: string }) {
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
          Deleted the workspace {e.name}. Its activity stays here until <Day iso={e.until} />
        </p>
        <div className="zq-pills">
          <span className="zq-pill-w">
            <a className="zq-pill" href={`${base}/activity?workspace=${e.id}`}>
              <span className="zq-pill-t">See its activity</span>
            </a>
          </span>
        </div>
      </div>
    </div>
  );
}

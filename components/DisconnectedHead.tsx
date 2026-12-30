import type { Disconnected } from "../lib/app-events";
import { Day } from "./activity/Time";
import { IntegrationMark } from "./Marks";

// On top of a disconnected instance's page: what it was and when it was
// connected. What it was used for follows.
export function DisconnectedHead({ d }: { d: Disconnected }) {
  return (
    <div className="zq-mu-panel zq-dc-page">
      <div className="zq-mu-mrow">
        <div className="zq-mu-mrow-h">
          <span className="zq-dc-ic" aria-hidden="true">
            <IntegrationMark slug={d.app.slug} name={d.app.name} logo={d.app.logo} size={20} />
          </span>
          <span className="zq-mu-mrow-t">
            <b>{d.alias}</b>
            <small>
              Connected on <Day iso={d.connectedAt.toISOString()} />
              {d.connectedBy ? ` by ${d.connectedBy.name}` : ""}
            </small>
            <small>
              Disconnected on <Day iso={d.disconnectedAt.toISOString()} />
              {d.disconnectedBy ? ` by ${d.disconnectedBy.name}` : ""}
            </small>
          </span>
        </div>
      </div>
    </div>
  );
}

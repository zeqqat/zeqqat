import { AddApp } from "./AddApp";
import { AgentPicker } from "./AgentPicker";
import { AgentWatch } from "./AgentWatch";

// The first screens. Setup on a new account (app/[org]/(account)/setup) is
// one step: connect your AI. Then you're in, and the overview of a workspace
// with no app yet offers any app to add. Neither is about where Zeqqat itself
// runs.

export function ConnectAi({ mcpUrl, urlId }: { mcpUrl: string; urlId?: string }) {
  return (
    <div className="zq-ob">
      <h1 className="zq-h">
        Connect your AI<span className="dot">.</span>
      </h1>
      <div className="zq-ob-col">
        <AgentPicker mcpUrl={mcpUrl} urlId={urlId} />
        <AgentWatch />
      </div>
    </div>
  );
}

export function FirstApp(props: {
  base: string; // /<account>/<workspace>
  account: string;
  organizationId: string;
  workspace: { id: string; slug: string };
  params: Record<string, string | string[] | undefined>;
}) {
  return (
    <div className="zq-ob">
      <AddApp first canConnect canImport {...props} />
    </div>
  );
}

// An invited member's first stop: connect their own agent. Everything else
// in the workspace opens once it is connected (components/AppShell.tsx).
export function MemberStart({ mcpUrl, organization }: { mcpUrl: string; organization: string; base?: string }) {
  return (
    <div className="zq-ob">
      <h1 className="zq-h">
        Welcome to {organization}
        <span className="dot">.</span>
      </h1>
      <p className="zq-sub">Connect your AI to get started.</p>
      <div className="zq-ob-col">
        <AgentPicker mcpUrl={mcpUrl} />
        <AgentWatch />
      </div>
    </div>
  );
}

import { agentName, knownAgent } from "../components/Marks";

// A harness is an app that runs other agents: T3 Code runs Claude Code,
// Codex, OpenCode and more. It signs in to Zeqqat once, under its own name,
// and passes each agent's messages on as they are, so each agent still says
// its own name when it connects (McpGatewayHttp.ts in
// github.com/pingdotgg/t3code). That name is how Zeqqat tells them apart. It
// is the agent's claim: shown, never used for access.
//
// An agent inside a harness that is set up in its own settings signs in by
// itself. Nothing in what it sends says it runs in a harness, so it stays an
// agent of its own.
const HARNESSES = [/^t3[\s_-]?code\b/i];

export const isHarness = (host: string) => HARNESSES.some((r) => r.test(host));

// The names a sign-in gave itself that are agents inside it. Most apps
// report a name that is only another word for themselves (ChatGPT says
// "openai-mcp"), so one Zeqqat knows as a single agent never has any, and in
// an app Zeqqat doesn't know only names it does know count.
export function agentsInside(host: string, apps: string[]): string[] {
  const harness = isHarness(host);
  if (!harness && knownAgent(host)) return [];
  return apps.filter((a) => agentName(a) !== agentName(host) && (harness || knownAgent(a)));
}

// "Claude Code in T3 Code", or just the agent's name.
export function agentFull(host: string, app: string | null | undefined): string {
  const inside = app ? agentsInside(host, [app])[0] : undefined;
  return inside ? `${agentName(inside)} in ${agentName(host)}` : agentName(host);
}

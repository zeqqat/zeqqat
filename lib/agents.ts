import { parseConnectionPath } from "./connection-paths";

export type AgentKey =
  | "claude"
  | "claudecode"
  | "chatgpt"
  | "cursor"
  | "grok"
  | "muse"
  | "gemini"
  | "perplexity"
  | "windsurf"
  | "t3code"
  | "other";

// Order is deliberate: Claude, Claude Code, ChatGPT, Cursor, Grok, Muse,
// then Gemini, Perplexity, Windsurf and T3 Code. VS Code is left out on purpose (few
// people use it as their agent now); "Another MCP client" covers it.
// `label` is the onboarding button's text, `name` the agent's own name (the
// tile on the Agents connect page, and what lib/agent-list.ts matches).
export const AGENTS: {
  key: AgentKey;
  label: string;
  name: string;
  logo: string | null;
  mono: boolean;
}[] = [
  { key: "claude", label: "Add to Claude", name: "Claude", logo: "/logos/claude.svg", mono: false },
  { key: "claudecode", label: "Claude Code", name: "Claude Code", logo: "/logos/claude.svg", mono: false },
  { key: "chatgpt", label: "ChatGPT", name: "ChatGPT", logo: "/logos/chatgpt.svg", mono: true },
  { key: "cursor", label: "Add to Cursor", name: "Cursor", logo: "/logos/cursor.svg", mono: true },
  { key: "grok", label: "Grok", name: "Grok", logo: "/logos/grok.svg", mono: true },
  { key: "muse", label: "Muse", name: "Muse", logo: "/logos/muse.png", mono: false },
  { key: "gemini", label: "Add to Gemini", name: "Gemini", logo: "/logos/gemini.svg", mono: false },
  { key: "perplexity", label: "Perplexity", name: "Perplexity", logo: "/logos/perplexity.svg", mono: true },
  { key: "windsurf", label: "Windsurf", name: "Windsurf", logo: "/logos/windsurf.svg", mono: true },
  { key: "t3code", label: "T3 Code", name: "T3 Code", logo: null, mono: true },
  { key: "other", label: "Another MCP client", name: "Another agent", logo: null, mono: true },
];

// Install links:
//   Claude  https://claude.com/docs/connectors/building/directory-vs-custom
//   Cursor  https://cursor.com/docs/mcp/install-links
//   Gemini  not in Google's docs: it is the address of the Gemini app's own
//           "Connect to an MCP server" form, which fills in mcp_url (checked
//           in Gemini 2026-12-24)
// ChatGPT, Grok and Muse have no link that fills in a server URL (checked
// 2026-11-12), so those stay copy and paste.
export function claudeInstallLink(mcpUrl: string, admin = false): string {
  const base = admin ? "https://claude.ai/admin-settings/connectors" : "https://claude.ai/customize/connectors";
  const name = claudeConnectorName(mcpUrl);
  return `${base}?modal=add-custom-connector&connectorName=${encodeURIComponent(name)}&connectorUrl=${encodeURIComponent(mcpUrl)}`;
}

// Claude calls our tools as mcp__<connector name>__<tool> and drops any
// tool whose full name is over 64 characters (the connector then shows zero
// tools). mcp__ (5) + __ (2) + our longest built-in (16) leaves 41.
export const MAX_CONNECTOR_NAME_LENGTH = 41;

// The name Claude's connector list shows: "Zeqqat | deployment (@gaita)".
// Connection first (it tells a person's connectors apart and survives
// truncation), owner in parentheses like "Name @username" elsewhere. No
// workspace: a connection can move between workspaces and Zeqqat can't
// rename a connector after it is added. Too long for the tool-name budget,
// the owner goes, then the connection.
export function claudeConnectorName(mcpUrl: string): string {
  let path = mcpUrl;
  try {
    path = new URL(mcpUrl).pathname;
  } catch {
    // Not a full URL; try it as a path.
  }
  const p = parseConnectionPath(path);
  if (!p) return "Zeqqat";
  const full = `Zeqqat | ${p.name} (@${p.org})`;
  if (full.length <= MAX_CONNECTOR_NAME_LENGTH) return full;
  const short = `Zeqqat | ${p.name}`;
  return short.length <= MAX_CONNECTOR_NAME_LENGTH ? short : "Zeqqat";
}

export function cursorInstallLink(mcpUrl: string): string {
  // btoa, not Buffer: this also runs in the browser. The JSON is plain ASCII.
  const config = btoa(JSON.stringify({ url: mcpUrl }));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=zeqqat&config=${encodeURIComponent(config)}`;
}

export function geminiInstallLink(mcpUrl: string): string {
  return `https://gemini.google.com/customize/connectors?mcp_url=${encodeURIComponent(mcpUrl)}`;
}

export const CHATGPT_PLUGINS_URL = "https://chatgpt.com/plugins";

export const GROK_CONNECTORS_URL = "https://grok.com/connectors";

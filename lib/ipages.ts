import fs from "node:fs";
import path from "node:path";
import type { DiagramGroup } from "../components/ipages/GatewayDiagram";
import { AGENTS, type AgentKey } from "./agents";

// The public /i pages (app/i/(site)): the MCP gateway page, the Dokploy MCP
// server page and one page per AI for connecting it to Dokploy. Everything a page
// says about an app comes from its bundled catalog, never typed in by hand.

// The AIs with their own page, in the order the pages list them. Each is
// one of lib/agents.ts's agents, so its connect steps are the dashboard's.
export type AiPage = { slug: string; key: AgentKey; name: string; logo: string; maker: string };

const SLUGS: Partial<Record<AgentKey, string>> = {
  claude: "claude",
  claudecode: "claude-code",
  chatgpt: "chatgpt",
  cursor: "cursor",
  gemini: "gemini",
  perplexity: "perplexity",
  grok: "grok",
  windsurf: "windsurf",
  muse: "muse",
};

const MAKER: Partial<Record<AgentKey, string>> = {
  claude: "Anthropic",
  claudecode: "Anthropic",
  chatgpt: "OpenAI",
  cursor: "Cursor",
  gemini: "Google",
  perplexity: "Perplexity",
  grok: "xAI",
  windsurf: "Windsurf",
  muse: "Muse",
};

export const AI_PAGES: AiPage[] = AGENTS.filter((a) => SLUGS[a.key]).map((a) => ({
  slug: SLUGS[a.key]!,
  key: a.key,
  name: a.name,
  logo: a.key === "claudecode" ? "/logos/claude-code.svg" : a.logo!,
  maker: MAKER[a.key] ?? a.name,
}));

export function aiPage(slug: string): AiPage | null {
  return AI_PAGES.find((a) => a.slug === slug) ?? null;
}

// What to paste into an agent that can set itself up (Claude Code,
// Cursor, Codex...). Chat apps can't add a connector themselves, so their
// pages also give the steps.
export function connectPrompt(mcpUrl: string, app?: string): string {
  const then = app ? `Then help me add my ${app} and show me what you can do with it.` : "Then help me add my apps and show me what you can do.";
  return `Connect to Zeqqat at ${mcpUrl} and help me sign in. ${then}`;
}

// Things to ask once connected. Each is something Zeqqat really does today
// with Dokploy (the tools named are real catalog tools).
export type Example = { ask: string; does: string };

export const DOKPLOY_EXAMPLES: Example[] = [
  { ask: "Why can't my app reach its database?", does: "Reads the app and the database, finds the wrong host. Passwords stay hidden." },
  { ask: "Show me the logs from my last deploy.", does: "Finds the failed build and shows the lines that matter." },
  { ask: "My disk is filling up. What's using it?", does: "Reads Docker's disk usage and says what can safely go." },
  { ask: "List my apps and tell me which ones aren't running.", does: "Goes through every project and its services." },
  { ask: "Create a Postgres database for my app and put its URL in the app's env.", does: "Creates it and wires it in. Your agent only ever sees the password as a handle." },
  { ask: "Redeploy my app and tell me when it's live.", does: "Starts the deploy and checks the address loads." },
];

// One app's catalog, counted by kind.
export type AppCatalog = { release: string; total: number; read: number; create: number; edit: number; delete: number };

export function appCatalog(slug: string): AppCatalog | null {
  const dir = path.join(process.cwd(), "catalog", slug);
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")) as { release: string };
    const kinds = JSON.parse(fs.readFileSync(path.join(dir, "kinds.json"), "utf8")) as { kinds: Record<string, string | { kind: string }> };
    const counts = { read: 0, create: 0, edit: 0, delete: 0 };
    for (const v of Object.values(kinds.kinds)) {
      const k = (typeof v === "string" ? v : v.kind) as keyof typeof counts;
      if (k in counts) counts[k]++;
    }
    return { release: manifest.release, total: counts.read + counts.create + counts.edit + counts.delete, ...counts };
  } catch {
    return null;
  }
}

// The apps with their own MCP server page.
export const APP_PAGES = [{ slug: "dokploy", name: "Dokploy", logo: "/logos/dokploy.svg", darkLogo: "/logos/dokploy-dark.svg" }];

// One card per maker; a maker's apps take turns on it.
export const DIAGRAM_GROUPS: DiagramGroup[] = [
  {
    maker: "Anthropic",
    items: [
      { name: "Claude", logo: "/logos/claude.svg", href: "/i/mcp-servers/dokploy/claude" },
      { name: "Claude Code", logo: "/logos/claude-code.svg", href: "/i/mcp-servers/dokploy/claude-code" },
    ],
  },
  {
    maker: "OpenAI",
    items: [
      { name: "ChatGPT", logo: "/logos/chatgpt.svg", href: "/i/mcp-servers/dokploy/chatgpt" },
      { name: "Codex", logo: "/logos/codex.svg" },
    ],
  },
  {
    maker: "Google",
    items: [
      { name: "Gemini", logo: "/logos/gemini.svg", href: "/i/mcp-servers/dokploy/gemini" },
      { name: "Antigravity", logo: "/logos/antigravity.svg" },
    ],
  },
  { maker: "Cursor", items: [{ name: "Cursor", logo: "/logos/cursor.svg", href: "/i/mcp-servers/dokploy/cursor" }] },
  { maker: "VS Code", items: [{ name: "VS Code", logo: "/logos/vscode.svg" }] },
  { maker: "Perplexity", items: [{ name: "Perplexity", logo: "/logos/perplexity.svg", href: "/i/mcp-servers/dokploy/perplexity" }] },
];

// What differs by AI, for its page: plan limits and how signing in works.
// Checked with the connect steps in components/AgentPanel.tsx.
export const AI_NOTES: Partial<Record<AgentKey, string[]>> = {
  claude: ["Claude opens with Zeqqat filled in from the Add to Claude button.", "On Team and Enterprise plans, an Owner adds the connector once and each member clicks Connect."],
  claudecode: ["One terminal command adds Zeqqat.", "Run /mcp inside Claude Code to sign in."],
  chatgpt: ["You add Zeqqat at chatgpt.com/plugins as a custom MCP server, with OAuth.", "On Business and Enterprise, an admin allows custom MCP servers first."],
  cursor: ["Cursor installs Zeqqat from the Add to Cursor button, or from ~/.cursor/mcp.json.", "Cursor asks you to sign in the first time."],
  gemini: ["Gemini CLI adds Zeqqat with one command, then /mcp auth zeqqat signs you in.", "The Gemini app uses a custom connector only when you start a message with @Zeqqat, and asks you to allow each call."],
  perplexity: ["In Perplexity, open Plugins and click Add custom.", "Custom connectors are on the Pro, Max and Enterprise plans."],
  grok: ["In Grok, add a custom connector with the Zeqqat address and sign in.", "Grok Bot can add it from a single message."],
  windsurf: ["Windsurf reads Zeqqat from its mcp_config.json file.", "After adding it, click Refresh and sign in when the browser opens."],
  muse: ["Send Muse one message and it creates the connector.", "Muse is available in the US and Canada."],
};

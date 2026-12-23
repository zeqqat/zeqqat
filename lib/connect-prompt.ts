// What to paste into an AI. One that can run commands (Claude Code, Cursor,
// Codex...) follows /auth.md (lib/auth-md.ts): it signs the person up or in,
// and connects itself. Chat apps can't, so /auth.md has them give the
// person the connector steps. `mcpUrl` is the fixed address, <site>/mcp, of
// zeqqat.com or of a self-hosted install.
export function connectPrompt(mcpUrl: string, app?: string): string {
  const site = mcpUrl.replace(/\/mcp$/, "");
  const then = app ? `Then help me add my ${app} and show me what you can do with it.` : "Then help me add my apps and show me what you can do.";
  return `Connect to Zeqqat at ${mcpUrl}. Follow ${site}/auth.md to sign me in. ${then}`;
}

// AI apps that finish a sign-in by hand. T3 Code gives a loopback
// redirect_uri like any desktop app, but nothing listens on it: its "Sign in"
// window asks the person to copy the address of the page that didn't load and
// paste it there (McpClientOAuth.ts in github.com/pingdotgg/t3code). Sending
// the browser there ends on "127.0.0.1 refused to connect", so /oauth/authorize
// shows that same address with a copy button instead.
//
// The name is the app's own claim, which is fine here: the address shown is
// the one the browser would have been sent to, and only a loopback one.
// Should T3 Code start listening, take it off this list.
const PASTES_BACK = [/^t3 code$/i];

export function isLoopback(redirectUri: string): boolean {
  try {
    const u = new URL(redirectUri);
    return u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

export function pastesBack(clientName: string, redirectUri: string): boolean {
  return isLoopback(redirectUri) && PASTES_BACK.some((r) => r.test(clientName.trim()));
}

// Claude Code listens, but not when it runs on another machine or stopped
// waiting; it then takes the same address pasted into its own prompt
// (code.claude.com/docs/en/mcp). Other apps aren't told this: most have
// nowhere to paste it.
export function takesPaste(clientName: string, redirectUri: string): boolean {
  return isLoopback(redirectUri) && /^claude(\.ai|\.com)$|^claude code\b/i.test(clientName.trim());
}

// Which chat a call came from. Zeqqat hands each agent connection an
// MCP session id at initialize (the Mcp-Session-Id response header, MCP
// Streamable HTTP); agents send it back on every later request. Activity
// uses it to show requests from the same chat side by side: agents often
// change their one-line reason mid-task, which splits one job into
// several requests, and this is how a person sees they belong together.
//
// It is only a label: Zeqqat keeps no session state and never refuses a
// call for a missing or unknown id. Whether one session is one chat is up
// to the agent (some reconnect per chat, some per call).

import { randomBytes } from "node:crypto";

export const CHAT_HEADER = "Mcp-Session-Id";
const PREFIX = "zqc_";
const SHAPE = /^(zqc_[A-Za-z0-9_-]{16,40})(?:\.([A-Za-z0-9_-]{1,120}))?$/;

export function newChatId(): string {
  return PREFIX + randomBytes(16).toString("base64url");
}

// The chat id a request carries, if it is one Zeqqat could have issued.
export function chatIdFrom(request: Request): string | null {
  return SHAPE.exec(request.headers.get(CHAT_HEADER) ?? "")?.[1] ?? null;
}

// An agent says its name only at initialize, so the id it is handed carries
// that name after a dot and every later request brings it back. Several
// agents can share one sign-in (lib/harness.ts), so the sign-in can't tell.
export function withApp(chatId: string, app: string | null): string {
  const tail = app ? Buffer.from(app).toString("base64url") : "";
  return tail && tail.length <= 120 ? `${chatId}.${tail}` : chatId;
}

export function chatAppFrom(request: Request): string | null {
  const tail = SHAPE.exec(request.headers.get(CHAT_HEADER) ?? "")?.[2];
  return tail ? cleanName(Buffer.from(tail, "base64url").toString("utf8")) : null;
}

// What an agent says about itself, safe to keep and show.
export function cleanName(v: unknown): string | null {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60) || null : null;
}

// Short label for people: the last 4 characters.
export function chatLabel(chatId: string): string {
  return chatId.slice(-4);
}

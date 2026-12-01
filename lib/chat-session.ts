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
const SHAPE = /^zqc_[A-Za-z0-9_-]{16,40}$/;

export function newChatId(): string {
  return PREFIX + randomBytes(16).toString("base64url");
}

// The chat id a request carries, if it is one Zeqqat could have issued.
export function chatIdFrom(request: Request): string | null {
  const v = request.headers.get(CHAT_HEADER);
  return v && SHAPE.test(v) ? v : null;
}

// Short label for people: the last 4 characters.
export function chatLabel(chatId: string): string {
  return chatId.slice(-4);
}

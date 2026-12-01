// The last guard on what a tool call hands back to the agent: any text past
// MAX_TEXT_CHARS is cut, and the cut is always said out loud, naming a tool
// that pages when the integration has one.
//
// Per-integration trims (Dokploy's application.one deploy history, its
// template bodies...) live in that integration's rules file
// (catalog/<slug>/rules.ts, run by lib/integration-rules.ts).
//
// The call log keeps the full, untrimmed response.

export const MAX_TEXT_CHARS = 8000;

const fmt = (n: number) => n.toLocaleString("en-US");

// Cuts text to `max` characters. Says where it was cut and how to get the
// rest. `head` (notes about handles, trims) is never cut. `paged` is the
// tool that pages through the same list, if there is one.
export function cutText(head: string, body: string, paged?: string, max = MAX_TEXT_CHARS): string {
  if (body.length <= max) return head + body;
  const how = paged
    ? `Use ${paged} with limit and offset for the rest.`
    : `Ask for less: a narrower tool or inputs (zeqqat_search), or read one item at a time.`;
  return `${head}${body.slice(0, max)}\n\n[Cut at ${fmt(max)} of ${fmt(body.length)} characters. ${how}]`;
}

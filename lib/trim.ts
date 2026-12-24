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

// A result that is a list (or an object holding one, like GitHub's
// { total_count, items }) is never cut in the middle: many AIs, Gemini
// among them, read only the text, and a list cut after its first big item
// reads as a list of one. (Coolify's list-applications answers 12,000
// characters per app: Gemini said one app was running when there were two.)
// So its items get shorter, one step at a time, until every one fits:
//   1. empty fields go, long values are cut
//   2. nested details go, except what names them (name, status...)
//   3. only what identifies an item stays
// If even that is too long, the first items are kept and the note says how
// many of how many. Anything that isn't a list falls back to cutText.
export function cutJson(head: string, data: unknown, paged?: string, max = MAX_TEXT_CHARS): string {
  const whole = JSON.stringify(data);
  if (whole.length <= max) return head + whole;
  const list = findList(data);
  if (!list) return cutText(head, whole, paged, max);
  const { items, wrap } = list;
  const how = "Read one item by itself for everything it holds.";

  let best = items;
  for (const step of [slim, flat, bare]) {
    const next = items.map(step);
    if (next.some(isEmpty)) break; // items this step can't name
    best = next;
    const text = JSON.stringify(wrap(best));
    if (text.length <= max) {
      return `${head}${text}\n\n[All ${fmt(items.length)} items are here, each shortened to fit: empty fields, long values or nested details are left out. ${how}]`;
    }
  }

  let n = 0;
  let size = JSON.stringify(wrap([])).length;
  while (n < best.length && size + JSON.stringify(best[n]).length + 1 <= max) size += JSON.stringify(best[n++]).length + 1;
  if (n === 0) return cutText(head, whole, paged, max);
  const rest = paged ? `Use ${paged} with limit and offset for the rest.` : "Ask for less for the rest: a filter, a page, or a narrower tool (zeqqat_search).";
  return `${head}${JSON.stringify(wrap(best.slice(0, n)))}\n\n[Only the first ${fmt(n)} of ${fmt(items.length)} items are here, each shortened. ${rest} ${how}]`;
}

type Item = Record<string, unknown>;
const isObject = (v: unknown): v is Item => typeof v === "object" && v !== null && !Array.isArray(v);
const isEmpty = (v: unknown) =>
  v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0) || (isObject(v) && Object.keys(v).length === 0);

// The list a result is about: the result itself, or its one field that is
// a list of objects. Two such fields, or none, and it isn't a list.
function findList(data: unknown): { items: Item[]; wrap: (items: Item[]) => unknown } | null {
  const isList = (v: unknown): v is Item[] => Array.isArray(v) && v.length > 0 && v.every(isObject);
  if (isList(data)) return { items: data, wrap: (items) => items };
  if (!isObject(data)) return null;
  const lists = Object.entries(data).filter(([, v]) => isList(v));
  if (lists.length !== 1) return null;
  const [key, items] = lists[0];
  return { items: items as Item[], wrap: (next) => ({ ...data, [key]: next }) };
}

const MAX_VALUE_CHARS = 200;

// A long value, cut. Never through a secret's handle ({{zq_secret_...}}):
// half a handle can't be passed back.
function shortValue(v: string): string {
  if (v.length <= MAX_VALUE_CHARS) return v;
  const cut = v.slice(0, MAX_VALUE_CHARS);
  const open = cut.lastIndexOf("{{");
  return `${open > cut.lastIndexOf("}}") ? cut.slice(0, open) : cut}...`;
}

function slimValue(v: unknown): unknown {
  if (typeof v === "string") return shortValue(v);
  if (Array.isArray(v)) return v.map(slimValue);
  return isObject(v) ? slim(v) : v;
}

function slim(item: Item): Item {
  return Object.fromEntries(
    Object.entries(item)
      .map(([k, v]) => [k, slimValue(v)] as const)
      .filter(([, v]) => !isEmpty(v)),
  );
}

// What tells one item from another, whatever the app calls it: name, id,
// status, address, dates (camelCase and snake_case).
const NAMING = /^(id|uuid|key|name|login|title|slug|number|state|status|type|kind|fqdn|domain|url|html_url|path|email)$|(_id|Id|_name|Name|_status|Status|_at|At)$/;
const naming = (item: Item): Item => Object.fromEntries(Object.entries(item).filter(([k, v]) => NAMING.test(k) && !Array.isArray(v) && !isObject(v)));

function flat(item: Item): Item {
  return slim(Object.fromEntries(Object.entries(item).map(([k, v]) => [k, isObject(v) ? naming(v) : Array.isArray(v) && v.some((x) => typeof x === "object") ? null : v])));
}

function bare(item: Item): Item {
  return slim(naming(item));
}

// Plain text (a CI job log, a build log, a file) usually ends with what
// matters: the error, the exit code, the summary. So a long plain text
// keeps its first `keepHead` characters and its end, and says what was
// skipped in between. The same cut text is both what the agent reads and
// the call's data, so no client ever gets a silently shorter copy.
export function cutTextEnds(head: string, body: string, max = MAX_TEXT_CHARS, keepHead = 1500): string {
  if (body.length <= max) return head + body;
  const tail = max - keepHead;
  const from = keepHead;
  const to = body.length - tail;
  return `${head}${body.slice(0, from)}\n\n[Skipped characters ${fmt(from)} to ${fmt(to)} of ${fmt(body.length)}. The start and the last ${fmt(tail)} are kept, since logs usually end with the error.]\n\n${body.slice(to)}`;
}

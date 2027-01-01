// When a loop's laps start: every few hours, on some days at a time, or once
// a month, in the time zone of whoever set it. Pure, so the form, the pages
// and the scheduler share it.

export type When =
  | { every: "hours"; hours: number }
  // No days listed: every day. 0 is Sunday.
  | { every: "day"; days: number[]; at: string }
  | { every: "month"; date: number; at: string };

export const HOURS = [1, 2, 3, 4, 6, 8, 12];
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAYS = [1, 2, 3, 4, 5];
const HOUR = 3600_000;

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz.length > 0 && tz.length <= 60;
  } catch {
    return false;
  }
}

// What a form or a row holds, checked. Null when it isn't a time at all.
export function whenFrom(raw: unknown): When | null {
  const w = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (w.every === "hours") return HOURS.includes(Number(w.hours)) ? { every: "hours", hours: Number(w.hours) } : null;
  const t = TIME.exec(String(w.at ?? "").trim());
  if (!t) return null;
  const at = `${Number(t[1])}:${t[2]}`;
  if (w.every === "day") {
    const days = [...new Set((Array.isArray(w.days) ? w.days : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
    return { every: "day", days: days.length === 7 ? [] : days, at };
  }
  const date = Number(w.date);
  return w.every === "month" && Number.isInteger(date) && date >= 1 && date <= 28 ? { every: "month", date, at } : null;
}

// The time a loop's own words name ("Every Monday 9:00"), to start the form
// with. Null for words it can't read.
export function whenIn(text: string | undefined): When | null {
  const s = (text ?? "").toLowerCase();
  const hours = /every\s+(\d+)?\s*hours?|hourly/.exec(s);
  if (hours) return whenFrom({ every: "hours", hours: Number(hours[1] ?? 1) });
  const t = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b(?!\s*(?:st|nd|rd|th|days?|weeks?))/.exec(s.replace(/\d+(?:st|nd|rd|th)/g, ""));
  let h = t ? Number(t[1]) : 9;
  if (t?.[3] === "pm" && h < 12) h += 12;
  if (t?.[3] === "am" && h === 12) h = 0;
  const at = `${h}:${t?.[2] ?? "00"}`;
  const date = /(\d+)(?:st|nd|rd|th)/.exec(s);
  if (/month/.test(s)) return whenFrom({ every: "month", date: date ? Number(date[1]) : 1, at });
  if (/weekday/.test(s)) return whenFrom({ every: "day", days: WEEKDAYS, at });
  const days = DAYS.flatMap((d, i) => (new RegExp(`\\b${d.slice(0, 3).toLowerCase()}`).test(s) ? [i] : []));
  if (days.length) return whenFrom({ every: "day", days, at });
  if (/week/.test(s)) return whenFrom({ every: "day", days: [1], at });
  return /da(y|ily)|morning|evening|night/.test(s) ? whenFrom({ every: "day", days: [], at }) : null;
}

const th = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

export function whenText(w: When): string {
  if (w.every === "hours") return w.hours === 1 ? "Every hour" : `Every ${w.hours} hours`;
  if (w.every === "month") return `Every month on the ${th(w.date)}, ${w.at}`;
  if (w.days.length === 0) return `Every day ${w.at}`;
  if (w.days.join() === WEEKDAYS.join()) return `Every weekday ${w.at}`;
  const names = w.days.map((d) => DAYS[d]);
  return `Every ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]} ${w.at}`;
}

type Local = { y: number; m: number; d: number; h: number; min: number; s: number };

function localOf(at: number, tz: string): Local {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(new Date(at));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: n("year"), m: n("month"), d: n("day"), h: n("hour"), min: n("minute"), s: n("second") };
}

// The moment it is this day and time in the zone. A time the clocks skip
// comes out an hour later; one they show twice is taken once.
function momentOf(y: number, m: number, d: number, at: string, tz: string): number {
  const [h, min] = at.split(":").map(Number);
  const wanted = Date.UTC(y, m - 1, d, h, min);
  const off = (t: number) => {
    const l = localOf(t, tz);
    return Date.UTC(l.y, l.m - 1, l.d, l.h, l.min, l.s) - t;
  };
  const first = wanted - off(wanted);
  const second = wanted - off(first);
  return off(second) === off(first) ? second : Math.max(first, second);
}

// The first time strictly after `after`.
export function nextAfter(w: When, tz: string, after: Date): Date {
  const from = Math.floor(after.getTime() / 1000) * 1000;
  if (w.every === "hours") return new Date((Math.floor(from / (w.hours * HOUR)) + 1) * w.hours * HOUR);
  const now = localOf(from, tz);
  if (w.every === "month") {
    for (let i = 0; i < 3; i++) {
      const day = new Date(Date.UTC(now.y, now.m - 1 + i, w.date));
      const t = momentOf(day.getUTCFullYear(), day.getUTCMonth() + 1, w.date, w.at, tz);
      if (t > after.getTime()) return new Date(t);
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const day = new Date(Date.UTC(now.y, now.m - 1, now.d + i));
      if (w.days.length && !w.days.includes(day.getUTCDay())) continue;
      const t = momentOf(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), w.at, tz);
      if (t > after.getTime()) return new Date(t);
    }
  }
  throw new Error("no next time");
}

// How many more times came and went after `due`, up to now.
export function missedSince(w: When, tz: string, due: Date, now: Date, most = 100): number {
  let n = 0;
  for (let t = nextAfter(w, tz, due); t <= now && n < most; t = nextAfter(w, tz, t)) n++;
  return n;
}

"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../InstancePage";
import { AgentMark } from "../Marks";

// Activity's filter row, the same pattern as an instance's Calls tab: "All",
// then each pick as a removable pill, then the sliders icon with the groups.
// Picks live in the address (?type=, ?status=, ?agent=, ?url=, ?person=,
// ?workspace=), so
// the server reads them and a filtered view can be shared. Within a group
// picks add up ("any of these"); groups narrow each other. "Calls",
// "Lookups only" and "Loop laps" are one choice, never two.

export type FilterChoices = {
  agents: { name: string; host: string }[];
  people: { id: string; username: string; name: string; image: string | null }[];
  urls: { id: string; name: string; shortId: string }[];
  deleted: { id: string; name: string }[];
};

type Group = "type" | "status" | "agent" | "url" | "person" | "workspace";
const MULTI: Group[] = ["status", "agent", "url", "person", "workspace"];
const TYPES = [
  ["calls", "Calls"],
  ["lookups", "Lookups only"],
  ["laps", "Loop laps"],
] as const;
const STATUSES = [
  ["blocked", "Blocked"],
  ["error", "Failed"],
  ["hidden", "Secrets hidden"],
] as const;

const Svg = ({ d }: { d: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {d}
  </svg>
);
const SLIDERS = (
  <Svg
    d={
      <>
        <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="10" cy="17" r="2" />
      </>
    }
  />
);
const X = <Svg d={<path d="M6 6l12 12M18 6L6 18" />} />;
const CHEV = <Svg d={<path d="M6 9l6 6 6-6" />} />;
const TICK = <Svg d={<path d="M5 12l5 5L20 7" />} />;

export function ActivityFilters({ choices }: { choices: FilterChoices }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState<Set<Group>>(new Set(["type", "status"]));
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => boxRef.current && !boxRef.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const list = (g: Group) => (params.get(g) ?? "").split(",").filter(Boolean);
  const today = params.get("when") === "today";
  const tile = params.get("show");
  const chat = params.get("chat");
  const picked: Record<Group, string[]> = { type: list("type").slice(0, 1), status: list("status"), agent: list("agent"), url: list("url"), person: list("person"), workspace: list("workspace") };
  const any = today || !!tile || !!chat || Object.values(picked).some((v) => v.length);

  function go(next: URLSearchParams) {
    const q = next.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }
  function toggle(g: Group, v: string) {
    const next = new URLSearchParams(params.toString());
    const cur = picked[g];
    const vals = MULTI.includes(g) ? (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]) : cur.includes(v) ? [] : [v];
    if (vals.length) next.set(g, vals.join(","));
    else next.delete(g);
    go(next);
  }
  function drop(key: "when" | "show" | "chat") {
    const next = new URLSearchParams(params.toString());
    next.delete(key);
    go(next);
  }

  const label = (g: Group, v: string): React.ReactNode => {
    if (g === "type") return TYPES.find((t) => t[0] === v)?.[1] ?? v;
    if (g === "status") return STATUSES.find((t) => t[0] === v)?.[1] ?? v;
    if (g === "agent") {
      const a = choices.agents.find((x) => x.name === v);
      return (
        <>
          {a && <AgentMark host={a.host} size={13} />}
          {v}
        </>
      );
    }
    if (g === "url") {
      const u = choices.urls.find((x) => x.id === v);
      return <code>{u ? `${u.name}/${u.shortId}` : "MCP URL"}</code>;
    }
    if (g === "workspace") return choices.deleted.find((x) => x.id === v)?.name ?? "Workspace";
    const p = choices.people.find((x) => x.username === v);
    return p ? (
      <>
        <Avatar p={{ id: p.id, name: p.name, image: p.image }} className="zq-mu-av zq-ip-fav" />
        {p.name}
      </>
    ) : (
      `@${v}`
    );
  };

  const groups: [Group, string, string[]][] = [
    ["type", "Show", TYPES.map((t) => t[0])],
    ["status", "Status", STATUSES.map((t) => t[0])],
    ["agent", "Agents", choices.agents.map((a) => a.name)],
    ["url", "MCP URLs", choices.urls.map((u) => u.id)],
    ["person", "People", choices.people.map((p) => p.username)],
    ...(choices.deleted.length ? [["workspace", "Deleted workspaces", choices.deleted.map((w) => w.id)] as [Group, string, string[]]] : []),
  ];

  const pill = (key: string, content: React.ReactNode, onRemove: () => void) => (
    <span className="zq-ip-fpill" key={key}>
      {content}
      <button type="button" aria-label="Remove" onClick={onRemove}>
        {X}
      </button>
    </span>
  );

  return (
    <div className="zq-ip-cfilters zq-act-filters">
      <button type="button" className={`zq-ip-pill zq-ip-all${any ? "" : " is-on"}`} onClick={() => go(new URLSearchParams())}>
        All
      </button>
      <div className="zq-ip-fchosen">
        {today && pill("when", "Today", () => drop("when"))}
        {tile && pill("show", tile === "blocked" ? "Blocked today" : "Secrets hidden today", () => drop("show"))}
        {chat && pill("chat", `Same chat (…${chat.slice(-4)})`, () => drop("chat"))}
        {(Object.keys(picked) as Group[]).flatMap((g) => picked[g].map((v) => pill(`${g}:${v}`, label(g, v), () => toggle(g, v))))}
      </div>
      <div className="zq-ip-filter" ref={boxRef}>
        <button type="button" className="zq-ip-filter-b" aria-label="Filter" aria-expanded={open} title="Filter" onClick={() => setOpen((v) => !v)}>
          {SLIDERS}
        </button>
        {open && (
          <div className="zq-ip-filter-m" role="dialog" aria-label="Filter">
            {groups.map(([g, title, values]) => {
              const isOpen = groupsOpen.has(g);
              return (
                <div className="zq-ip-fg" key={g}>
                  <button
                    type="button"
                    className="zq-ip-fg-h"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setGroupsOpen((o) => {
                        const n = new Set(o);
                        if (n.has(g)) n.delete(g);
                        else n.add(g);
                        return n;
                      })
                    }
                  >
                    <span>{title}</span>
                    {picked[g].length > 0 && <b className="zq-ip-fg-n">{picked[g].length}</b>}
                    <span className={`zq-ip-fg-chev${isOpen ? " is-open" : ""}`}>{CHEV}</span>
                  </button>
                  {isOpen && (
                    <div className="zq-ip-fg-opts">
                      {values.length === 0 && <span className="zq-ip-none">None yet</span>}
                      {values.map((v) => {
                        const on = picked[g].includes(v);
                        return (
                          <button type="button" key={v} className={`zq-ip-opt${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => toggle(g, v)}>
                            {on && <span className="zq-ip-opt-tick">{TICK}</span>}
                            {label(g, v)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

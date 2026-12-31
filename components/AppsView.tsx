"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NoAppMatches, useAppFind } from "./AppFind";
import { useBase } from "./DashboardBase";
import { AccountPic, Card, fmt, series, STATUS_WORDS, sum, type InstanceCard } from "./InstanceCards";
import { IntegrationMark } from "./Marks";
import { Icon, PeriodPick, Spark, type Period, type UrlUsage } from "./McpUrls";
import { WhatIsThis } from "./WhatIsThis";
import { accountLine } from "../lib/account-line";
import { APPS_ALL_COOKIE, groupByApp } from "../lib/app-groups";
import { APP_ABOUT, type AppTag } from "../lib/app-presets";
import { changedPart } from "../lib/version-diff";

// The Apps page (<account>/apps and <workspace>/apps): one card per app,
// summed over its instances. "Instances & accounts" (off by default, kept in
// a cookie so the page renders right the first time) lists every one of them
// instead. A card opens the same page narrowed to that app: its card on top,
// then tabs (Instances, Tools, Calls, Connected) that the page passes in as
// `detail`. Under the app's name are the accounts its instances belong to, one
// to a line (five, then a button for the rest), or what the app does for a
// single one that has no account to show; never the instances' names.

type Totals = Record<string, { urls: number; people: number }>;

const add = (lists: number[][]) => lists[0].map((_, i) => lists.reduce((t, l) => t + (l[i] ?? 0), 0));
const usageOf = (cards: InstanceCard[]): UrlUsage => ({ days: add(cards.map((c) => c.usage.days)), hours: add(cards.map((c) => c.usage.hours)) });
const plural = (n: number) => `${n} instance${n === 1 ? "" : "s"}`;
const isBad = (s: string | null) => s !== null && s !== "ok";

// One instance: a full ring. More: the ring is split, one arc each.
function Ring({ cards }: { cards: InstanceCard[] }) {
  const first = cards[0];
  const bad = cards.filter((c) => isBad(c.status));
  const word = bad.length
    ? bad.map((c) => `${c.name}: ${STATUS_WORDS[c.status!] ?? c.status}`).join(", ")
    : cards.every((c) => c.status === "ok")
      ? cards.length === 1
        ? "Reachable"
        : `${plural(cards.length)}, all reachable`
      : "Not checked yet";
  const split = cards.length > 1;
  const tone = split ? " is-split" : bad.length ? " is-bad" : first.status === "ok" ? " is-ok" : "";
  const gap = 4;
  const arc = 100 / cards.length - gap;
  return (
    <span className={`zq-di-ring${tone}`} title={word} aria-label={word}>
      {split && (
        <svg className="zq-di-arcs" viewBox="0 0 40 40" aria-hidden="true">
          {cards.map((c, i) => (
            <circle
              key={c.id}
              className={c.status === "ok" ? "is-ok" : isBad(c.status) ? "is-bad" : undefined}
              cx="20"
              cy="20"
              r="19"
              pathLength="100"
              strokeDasharray={`${arc} ${100 - arc}`}
              strokeDashoffset={-((i * 100) / cards.length + gap / 2)}
            />
          ))}
        </svg>
      )}
      <IntegrationMark slug={first.appSlug} name={first.appName} logo={first.appLogo} size={18} />
      {bad.length > 0 && (
        <span className="zq-di-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 3l9.5 16.5h-19z" />
            <path d="M12 10v4M12 17.2v.1" />
          </svg>
        </span>
      )}
    </span>
  );
}

// "2 instances", with the faint line under it when one of them is behind.
function CountPill({ cards }: { cards: InstanceCard[] }) {
  const [open, setOpen] = useState(false);
  const behind = cards.find((c) => c.version && c.latest && changedPart(c.version, c.latest) !== null);
  const app = cards[0].appName;
  const latest = behind?.latest ? (behind.latest.startsWith("v") ? behind.latest : `v${behind.latest}`) : null;
  return (
    <span className="zq-di-pw">
      <button
        type="button"
        className="zq-di-vp"
        aria-expanded={open}
        aria-label={`${app}, ${plural(cards.length)}${latest ? `, ${latest} is out` : ""}`}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span className={behind ? "zq-di-ch" : undefined}>{plural(cards.length)}</span>
      </button>
      {open && (
        <span className="zq-di-pop" role="status" onClick={(e) => e.stopPropagation()}>
          {behind ? (
            <>
              {behind.name}: {app} <b>{latest}</b> is out
            </>
          ) : cards.every((c) => c.latest) ? (
            <>Latest {app}</>
          ) : (
            plural(cards.length)
          )}
        </span>
      )}
    </span>
  );
}

// Which accounts an app's instances are, each once with how many have it. One
// instance alone that can't say leaves the line to what the app does; beside
// others it still gets its own, so the list never shows fewer than there are.
function accountsIn(cards: InstanceCard[]) {
  const out: { line: string; card: InstanceCard; count: number }[] = [];
  for (const card of cards) {
    const alone = cards.length === 1;
    const line = accountLine(card.host, alone && card.account?.keyOnly ? null : card.account) ?? (alone ? null : "Account not known");
    if (!line) continue;
    const same = out.find((a) => a.line === line);
    if (same) same.count++;
    else out.push({ line, card, count: 1 });
  }
  return out;
}

const SHOWN = 5;
function Accounts({ accounts }: { accounts: ReturnType<typeof accountsIn> }) {
  const [all, setAll] = useState(false);
  // One more line is no longer than the button that would stand for it.
  const shown = all || accounts.length <= SHOWN + 1 ? accounts : accounts.slice(0, SHOWN);
  return (
    <span className="zq-di-host is-who">
      {shown.map(({ line, card, count }) => (
        <span key={card.id} className="zq-di-acct">
          <AccountPic account={card.account} />
          <span>
            {line}
            {count > 1 && <small> ({plural(count)})</small>}
          </span>
        </span>
      ))}
      {shown.length < accounts.length && (
        <button
          type="button"
          className="zq-di-more"
          onClick={(e) => {
            e.stopPropagation();
            setAll(true);
          }}
        >
          {accounts.length - shown.length} more
        </button>
      )}
    </span>
  );
}

function AppCard({ cards, total, linkBase, linked = true }: { cards: InstanceCard[]; total: { urls: number; people: number }; linkBase: string; linked?: boolean }) {
  const [period, setPeriod] = useState<Period>("week");
  const router = useRouter();
  const { appName, appSlug } = cards[0];
  const names = cards.map((c) => c.name).join(", ");
  const accounts = accountsIn(cards);
  const values = series(usageOf(cards), period);
  const workspaces = cards[0].workspaces ? [...new Set(cards.flatMap((c) => c.workspaces ?? []))] : null;
  const href = `${linkBase}/apps?app=${encodeURIComponent(appSlug)}`;
  return (
    <div
      className={`zq-di-card${linked ? "" : " is-static"}`}
      {...(linked
        ? {
            role: "link",
            tabIndex: 0,
            "aria-label": `${appName}, ${names}${accounts.length ? `. ${accounts.map((a) => a.line).join(", ")}` : ""}`,
            onClick: () => router.push(href),
            onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
              if (e.key === "Enter" && e.target === e.currentTarget) router.push(href);
            },
          }
        : {})}
    >
      <Ring cards={cards} />
      <div className="zq-di-g">
        <b className="zq-di-name">{appName}</b>
        {accounts.length ? <Accounts accounts={accounts} /> : <span className="zq-di-host">{APP_ABOUT[appSlug] ?? ""}</span>}
        <span className="zq-di-counts zq-mu-counts">
          {workspaces && (
            <span className="zq-mu-ic" title={workspaces.length ? `Workspaces that can use it: ${workspaces.join(", ")}` : "No workspace can use it yet"}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="4" y="4" width="16" height="16" rx="4" />
                <path d="M9 4v16" />
              </svg>
              <b>{workspaces.length}</b>
            </span>
          )}
          <span className="zq-mu-ic" title={`${total.urls} MCP URL${total.urls === 1 ? "" : "s"} reach it`}>
            <Icon name="link" />
            <b>{total.urls}</b>
          </span>
          <span className="zq-mu-ic" title={`${total.people} ${total.people === 1 ? "person" : "people"} connected`}>
            <Icon name="person" />
            <b>{total.people}</b>
          </span>
        </span>
        <span className="zq-di-use">
          <Spark values={values} label={`Calls ${period === "today" ? "today" : period === "week" ? "this week" : "this month"}`} w={80} h={22} />
          <span className="zq-mu-calls">
            <b>{fmt(sum(values))}</b>
            <PeriodPick value={period} onChange={setPeriod} />
          </span>
        </span>
        <span className="zq-di-ver">
          <CountPill cards={cards} />
        </span>
      </div>
    </div>
  );
}

export function AppsView({
  cards,
  totals,
  app,
  initialAll,
  addSlot,
  appAddSlot,
  emptyText,
  what = false,
  linkBase,
  detail,
  startQ = "",
  startTags = [],
}: {
  cards: InstanceCard[];
  totals: Totals;
  // Set on one app's page.
  app: string | null;
  initialAll: boolean;
  addSlot: React.ReactNode;
  appAddSlot: React.ReactNode;
  emptyText: string;
  what?: boolean;
  linkBase?: string;
  // One app's page: the tabs under its card.
  detail?: React.ReactNode;
  // The list's search and tags, as the address has them.
  startQ?: string;
  startTags?: AppTag[];
}) {
  const { ws: wsBase } = useBase();
  const base = linkBase ?? wsBase;
  const groups = groupByApp(cards);
  const one = app ? groups.find((g) => g[0].appSlug === app) : undefined;

  if (one) {
    return (
      <div className="zq-mu-page">
        <div className="zq-di-list zq-ip-one">
          <AppCard cards={one} total={totals[one[0].appSlug] ?? { urls: 0, people: 0 }} linkBase={base} linked={false} />
        </div>
        {detail ?? (
          <>
            {appAddSlot && <div className="zq-apps-add">{appAddSlot}</div>}
            <div className="zq-di-list">
              {one.map((c) => (
                <Card key={c.id} c={c} linkBase={linkBase} />
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="zq-mu-head">
        {groups.length > 0 && (
          <div className="zq-mu-total">
            <span className="zq-mu-total-n">{groups.length}</span>
            <span className="zq-mu-total-l">{groups.length === 1 ? "app" : "apps"}</span>
          </div>
        )}
        <span className="zq-mu-head-r">{addSlot}</span>
      </div>
      {groups.length === 0 && <p className="zq-empty">{emptyText}</p>}
      {groups.length > 0 && (
        <>
          {what && (
            <WhatIsThis open>
              Each app you connect is an instance. Your account owns it, and you choose which workspaces can use it.
            </WhatIsThis>
          )}
          <AppsList groups={groups} totals={totals} initialAll={initialAll} base={base} linkBase={linkBase} startQ={startQ} startTags={startTags} />
        </>
      )}
    </div>
  );
}

// The connected apps, with search and tags over them. An app is also found
// by the name or address of one of its instances.
function AppsList({
  groups,
  totals,
  initialAll,
  base,
  linkBase,
  startQ,
  startTags,
}: {
  groups: InstanceCard[][];
  totals: Totals;
  initialAll: boolean;
  base: string;
  linkBase?: string;
  startQ: string;
  startTags: AppTag[];
}) {
  const [all, setAll] = useState(initialAll);
  const apps = groups.map((cards) => ({ slug: cards[0].appSlug, name: cards[0].appName, more: cards.flatMap((c) => [c.name, c.host, c.account?.name ?? ""]), cards }));
  const { shown, clear, bar } = useAppFind(apps, startQ, startTags);
  const totalOf = (g: InstanceCard[]) => totals[g[0].appSlug] ?? { urls: 0, people: 0 };
  const toggle = () => {
    document.cookie = `${APPS_ALL_COOKIE}=${all ? "0" : "1"}; path=/; max-age=31536000; samesite=lax`;
    setAll(!all);
  };
  return (
    <>
      {groups.length > 1 && bar}
      <div className="zq-apps-eye-row">
        <button type="button" className={`zq-apps-eye${all ? " is-on" : ""}`} aria-pressed={all} onClick={toggle}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {all ? (
              <>
                <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </>
            ) : (
              <path d="M10.7 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-2.6 3.3M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
            )}
          </svg>
          Instances &amp; accounts
        </button>
      </div>
      {shown.length === 0 && <NoAppMatches onClear={clear} />}
      {all ? (
        shown.map(({ cards: g }) => (
          <section key={g[0].appSlug} className="zq-apps-group">
            <h2>
              <IntegrationMark slug={g[0].appSlug} name={g[0].appName} logo={g[0].appLogo} size={15} />
              <span>{g[0].appName}</span>
            </h2>
            <div className="zq-di-list">
              {g.map((c) => (
                <Card key={c.id} c={c} linkBase={linkBase} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <div className="zq-di-list">
          {shown.map(({ cards: g }) => (
            <AppCard key={g[0].appSlug} cards={g} total={totalOf(g)} linkBase={base} />
          ))}
        </div>
      )}
    </>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { IntegrationMark } from "../Marks";

// Under "via <agent>": which instances a request reached and which MCP URLs
// it came through. One shows its name; more than one shows the icon and a
// count, and a click lists them with their calls.
// `app` is the app an instance belongs to, so its pill shows that app's logo.
export type PillItem = {
  key: string;
  label: string;
  calls: number;
  href: string | null;
  app?: { slug: string; name: string; logo: string | null };
};

// Names like prod_eu: the font's underscore renders thinner than the
// letters at this size, so each one is drawn as a bar of the letters' weight.
function Name({ text }: { text: string }) {
  const parts = text.split("_");
  return (
    <span className="zq-pill-t">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <span className="zq-us">_</span>}
          {p}
        </span>
      ))}
    </span>
  );
}

// The instance's own app logo; an app with none gets its first letter.
function AppIcon({ app }: { app?: PillItem["app"] }) {
  return (
    <span className="zq-pill-ic zq-pill-app" aria-hidden="true">
      <IntegrationMark slug={app?.slug ?? ""} name={app?.name ?? "?"} logo={app?.logo ?? null} size={12} />
    </span>
  );
}

// Instances of more than one app: a plain server, since no one logo fits.
function ServerIcon() {
  return (
    <svg className="zq-pill-ic" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="7" rx="1.5" />
      <rect x="4" y="13" width="16" height="7" rx="1.5" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg className="zq-pill-ic" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  );
}

function Pill({ kind, items }: { kind: "instance" | "url"; items: PillItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (items.length === 0) return null;
  const icon = (it?: PillItem) => (kind === "instance" ? <AppIcon app={it?.app} /> : <LinkIcon />);
  const what = (it?: PillItem) => (kind === "instance" ? `${it?.app?.name ?? "App"} instance` : "MCP URL");
  // Several instances of one app keep that app's logo on the count.
  const sameApp = kind === "instance" && items.every((i) => i.app?.slug && i.app.slug === items[0].app?.slug);

  if (items.length === 1) {
    const it = items[0];
    const inner = (
      <>
        {icon(it)}
        <Name text={it.label} />
      </>
    );
    return (
      <span className="zq-pill-w">
        {it.href ? (
          <a className="zq-pill" href={it.href} title={`${what(it)}: ${it.label}`}>
            {inner}
          </a>
        ) : (
          <span className="zq-pill is-static" title={`${what(it)}: ${it.label}`}>
            {inner}
          </span>
        )}
      </span>
    );
  }

  const tip = kind === "instance" ? `${items.length} instances` : `${items.length} MCP URLs`;
  return (
    <span className="zq-pill-w" ref={ref}>
      <button
        type="button"
        className="zq-pill"
        title={tip}
        aria-label={tip}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {kind === "instance" && !sameApp ? <ServerIcon /> : icon(items[0])}
        <b className="zq-pill-n">{items.length}</b>
      </button>
      {open && (
        <span className="zq-pill-pop" role="menu">
          {items.map((it) => {
            const row = (
              <>
                {icon(it)}
                <Name text={it.label} />
                <small>{it.calls === 1 ? "1 call" : `${it.calls} calls`}</small>
              </>
            );
            return it.href ? (
              <a key={it.key} href={it.href} role="menuitem">
                {row}
              </a>
            ) : (
              <span key={it.key} role="menuitem">
                {row}
              </span>
            );
          })}
        </span>
      )}
    </span>
  );
}

function ChatIcon() {
  return (
    <svg className="zq-pill-ic" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
    </svg>
  );
}

// Requests from one chat with the agent (lib/chat-session.ts): opens the
// Activity list filtered to that chat. Agents often change their reason
// mid-task, so one job can be several requests.
export type ChatPill = { href: string; requests: number };

export function Pills({ instances, urls, chat }: { instances: PillItem[]; urls: PillItem[]; chat?: ChatPill | null }) {
  if (instances.length === 0 && urls.length === 0 && !chat) return null;
  return (
    <div className="zq-pills">
      <Pill kind="instance" items={instances} />
      <Pill kind="url" items={urls} />
      {chat && (
        <span className="zq-pill-w">
          <a className="zq-pill" href={chat.href} title={`${chat.requests} requests from the same chat with the agent`}>
            <ChatIcon />
            <span className="zq-pill-t">Same chat · {chat.requests}</span>
          </a>
        </span>
      )}
    </div>
  );
}

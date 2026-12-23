"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { deleteAction, duplicateAction, setStatusAction, setVisibilityAction } from "../../lib/actions/loops";
import { colorOf } from "../../lib/avatar-color";
import type { AppInfo, LoopCardData } from "../../lib/loops/pages";
import { Modal } from "../AccountPages";
import { IntegrationMark } from "../Marks";
import { WorkspaceAvatar } from "../PathSwitch";
import "./loops.css";

// A loop's card: the same one on the loops list, on the loop's own page and
// on its public page. The layout is Gaita's (2026-12-22): avatar left, name
// with its tags, "By", the description in full, the KPI in a pill, the apps
// under it on a wash of their own colour, and a footer that ends in share
// and play. The three dots line up with the play icon's right tip. On a list
// the whole card opens the loop; what has a click of its own sits above that.

const WASH: Record<string, string> = {
  search_console: "#4285f4",
  google_analytics: "#f9ab00",
  openseo: "#2e6fe0",
  cloudflare: "#f38020",
  coolify: "#8c52ff",
  stripe: "#635bff",
  posthog: "#f54e00",
};
const SHOWN = 5;

const Icon = ({ children, size = 14, fill }: { children: React.ReactNode; size?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export function OwnerAvatar({ owner, size }: { owner: LoopCardData["owner"]; size: number }) {
  const cls = `zq-lp-av${owner.person ? "" : " is-org"}`;
  if (owner.image) {
    // eslint-disable-next-line @next/next/no-img-element -- avatar from the sign-in provider
    return <img className={cls} src={owner.image} alt="" width={size} height={size} style={{ width: size, height: size }} referrerPolicy="no-referrer" />;
  }
  return (
    <span className={cls} aria-hidden="true" style={{ width: size, height: size, background: colorOf(owner.slug), fontSize: Math.round(size * 0.4) }}>
      {(owner.name || owner.slug).trim().charAt(0).toUpperCase()}
    </span>
  );
}

function KpiPill({ kpi, shared }: { kpi: LoopCardData["kpi"]; shared?: boolean }) {
  const [open, setOpen] = useState(false);
  const change = kpi.change && (
    <span className={`zq-lp-chg ${kpi.change.good ? "is-good" : "is-bad"}`}>
      <Icon size={12}>
        <path d={kpi.change.arrow === "up" ? "M12 19V5M6 11l6-6 6 6" : "M12 5v14M6 13l6 6 6-6"} />
      </Icon>
      {open ? kpi.change.long : kpi.change.short}
    </span>
  );
  return (
    <button type="button" className="zq-lp-kpi" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <span className="zq-lp-kpi-l">KPI</span>
      {(open || kpi.value === null) && <span className="zq-lp-kpi-n">{kpi.name}</span>}
      {kpi.value !== null && <b>{kpi.value}</b>}
      {open && kpi.value === null && !shared && <span className="zq-lp-kpi-n">not measured yet</span>}
      {change}
    </button>
  );
}

function washOf(slug: string): React.CSSProperties {
  return { "--wash": WASH[slug] ?? "var(--fg)" } as React.CSSProperties;
}

export function AppLogos({ apps }: { apps: AppInfo[] }) {
  const [open, setOpen] = useState(false);
  if (apps.length === 0) return null;
  return (
    <button type="button" className="zq-lp-apps" aria-expanded={open} aria-label={`Apps: ${apps.map((a) => a.name).join(", ")}`} onClick={() => setOpen((v) => !v)}>
      {open
        ? apps.map((a) => (
            <span key={a.slug} className="zq-lp-app is-name" style={washOf(a.slug)}>
              <IntegrationMark slug={a.slug} name={a.name} logo={a.logo} size={15} />
              {a.name}
            </span>
          ))
        : apps.slice(0, SHOWN).map((a) => (
            <span key={a.slug} className="zq-lp-app" style={washOf(a.slug)} title={a.name}>
              <IntegrationMark slug={a.slug} name={a.name} logo={a.logo} size={16} />
            </span>
          ))}
      {!open && apps.length > SHOWN && <span className="zq-lp-more">+{apps.length - SHOWN} more</span>}
    </button>
  );
}

// The name, its tags and who made it. The tags follow the name while they fit
// on its line; when they don't, they go to the right of "By" and wrap there,
// so "By" always stays right under the name. The server can't know the widths,
// so phones start with the tags beside "By" (loops.css) and this settles it.
function Head({ name, tags, by, children }: { name: React.ReactNode; tags: React.ReactNode; by: React.ReactNode; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const title = el.querySelector<HTMLElement>(".zq-lp-name")!;
      title.style.cssText = "white-space:nowrap;width:max-content";
      const wide = title.getBoundingClientRect().width;
      title.style.cssText = "";
      const pills = [...el.querySelector(".zq-lp-tags")!.children].reduce((n, t) => n + 6 + t.getBoundingClientRect().width, 0);
      const room = el.clientWidth - parseFloat(getComputedStyle(el).paddingRight);
      el.dataset.tags = Math.ceil(wide + pills) + 4 > room ? "by" : "name";
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    // The display font changes the name's width when it arrives.
    void document.fonts?.ready.then(fit);
    return () => watch.disconnect();
  }, [name, tags]);
  return (
    <div className="zq-lp-head" ref={ref}>
      {name}
      <div className="zq-lp-tags">{tags}</div>
      <div className="zq-lp-by">{by}</div>
      {children}
    </div>
  );
}

export type CardRights = { edit: boolean; own: boolean };

export function LoopCard({
  l,
  href,
  base,
  rights = { edit: false, own: false },
  heading,
  shared,
  shareOpen,
}: {
  l: LoopCardData;
  // Where the card opens; not on the loop's own page.
  href?: string;
  // The loops list this card is under, for its menu. Not on public pages.
  base?: string;
  rights?: CardRights;
  heading?: boolean;
  // The public view: no laps, "copied" in their place.
  shared?: boolean;
  shareOpen?: boolean;
}) {
  const [box, setBox] = useState<"run" | "share" | "delete" | null>(shareOpen ? "share" : null);
  const [copied, setCopied] = useState<"no" | "yes" | "again" | "failed">("no");
  const copy = async (again: boolean) => {
    try {
      await navigator.clipboard.writeText(l.prompt);
      setCopied(again ? "again" : "yes");
    } catch {
      setCopied("failed");
    }
  };
  const Name = heading ? "h1" : "h2";
  const profile = `/${l.owner.slug}`;
  return (
    <article className={`zq-lp-card${href ? " is-link" : ""}`}>
      {href && <a className="zq-lp-go" href={href} aria-label={l.name} />}
      <div className="zq-lp-top">
        <a className="zq-lp-avl" href={profile} tabIndex={-1} aria-hidden="true">
          <OwnerAvatar owner={l.owner} size={52} />
        </a>
        <div className="zq-lp-main">
          <Head
            name={<Name className="zq-lp-name">{l.name}</Name>}
            tags={
              <>
                <span className={`zq-lp-tag is-${l.kind}`}>{l.kindLabel}</span>
                {!shared && <span className="zq-lp-tag is-line">{l.isPublic ? "Public" : "Private"}</span>}
                <span className="zq-lp-tag is-v">v{l.version}</span>
                {l.workspace && (
                  <a className="zq-lp-tag is-line is-ws" href={l.workspace.href} title={`Loops in the ${l.workspace.name} workspace`}>
                    <WorkspaceAvatar name={l.workspace.name} />
                    <span>{l.workspace.name}</span>
                  </a>
                )}
                {l.status === "paused" && <span className="zq-lp-tag is-warn">Paused</span>}
                {l.status === "done" && <span className="zq-lp-tag is-growth">Goal reached</span>}
              </>
            }
            by={
              <>
                By{" "}
                <a href={profile}>
                  <b>{l.owner.name}</b> @{l.owner.slug}
                </a>
              </>
            }
          >
            {base && rights.edit && <CardMenu l={l} base={base} rights={rights} onRun={() => { void copy(false); setBox("run"); }} onShare={() => setBox("share")} onDelete={() => setBox("delete")} />}
          </Head>
          {l.description && <p className="zq-lp-desc">{l.description}</p>}
          {l.needs && <p className="zq-lp-needs">{l.needs}</p>}
          <div className="zq-lp-marks">
            <KpiPill kpi={l.kpi} shared={shared} />
            <AppLogos apps={l.apps} />
          </div>
        </div>
      </div>
      <div className="zq-lp-foot">
        <span className="zq-lp-fact">
          {shared ? (
            <>
              <Icon>
                <path d="M9 9h10v11H9zM5 15V4h10" />
              </Icon>
              <span>
                <b>{l.copies}</b> {l.copies === 1 ? "copy" : "copies"}
              </span>
            </>
          ) : (
            <>
              <Icon>
                <path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" />
              </Icon>
              <span>
                <b>{l.laps}</b> {l.laps === 1 ? "lap" : "laps"}
              </span>
            </>
          )}
        </span>
        <span className="zq-lp-fact">
          <Icon>
            <circle cx="5" cy="6" r="1.5" />
            <circle cx="5" cy="12" r="1.5" />
            <circle cx="5" cy="18" r="1.5" />
            <path d="M10 6h10M10 12h10M10 18h10" />
          </Icon>
          <span>
            <b>{l.steps}</b> {l.steps === 1 ? "step" : "steps"}
          </span>
        </span>
        <span className="zq-lp-fact">
          <Icon>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </Icon>
          <span>{l.runs}</span>
        </span>
        <span className="zq-lp-acts">
          <button type="button" className="zq-lp-ib" aria-label="Share" title="Share" onClick={() => setBox("share")}>
            <Icon size={16}>
              <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
            </Icon>
          </button>
          <button
            type="button"
            className="zq-lp-ib"
            aria-label="Run this loop"
            title="Run this loop"
            onClick={() => {
              void copy(false);
              setBox("run");
            }}
          >
            <Icon size={16}>
              <path d="M7 4.5v15l13-7.5z" />
            </Icon>
          </button>
        </span>
      </div>

      {box === "run" && (
        <Modal title="Use this loop" onClose={() => setBox(null)}>
          <div className="zq-lp-run">
            <p className={`zq-lp-copied${copied === "failed" ? " is-off" : ""}`} role="status">
              {copied === "failed" ? "Copy this prompt:" : copied === "again" ? "Copied again" : "Prompt copied"}
            </p>
            <p>Paste it into your AI agent, like Claude, ChatGPT or Cursor. It does the rest.</p>
            <pre tabIndex={0}>{l.prompt}</pre>
            <div className="zq-lp-btns">
              <button type="button" className="zq-action" onClick={() => void copy(true)}>
                {copied === "failed" ? "Copy" : "Copy again"}
              </button>
              <button type="button" className="zq-action zq-action-primary" onClick={() => setBox(null)}>
                Done
              </button>
            </div>
          </div>
        </Modal>
      )}
      {box === "share" && (
        <Modal title="Share this loop" onClose={() => setBox(null)}>
          <Share l={l} base={base} rights={rights} shared={shared} />
        </Modal>
      )}
      {box === "delete" && base && (
        <Modal title="Delete this loop?" onClose={() => setBox(null)}>
          <div className="zq-lp-run">
            <p>
              {l.name}, its {l.laps} {l.laps === 1 ? "lap" : "laps"}, lessons and versions are deleted for good. Copies others made stay theirs.
            </p>
            <form action={deleteAction} className="zq-lp-btns">
              <input type="hidden" name="loop_id" value={l.id} />
              <input type="hidden" name="base" value={base} />
              <button type="button" className="zq-action" onClick={() => setBox(null)}>
                Keep it
              </button>
              <button type="submit" className="zq-action zq-action-danger">
                Delete for good
              </button>
            </form>
          </div>
        </Modal>
      )}
    </article>
  );
}

function CardMenu({ l, base, rights, onRun, onShare, onDelete }: { l: LoopCardData; base: string; rights: CardRights; onRun: () => void; onShare: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const ids = (
    <>
      <input type="hidden" name="loop_id" value={l.id} />
      <input type="hidden" name="base" value={base} />
    </>
  );
  return (
    <span className="zq-lp-menu" ref={ref}>
      <button type="button" className="zq-lp-dots" aria-label="Loop options" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon size={18} fill>
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </Icon>
      </button>
      {open && (
        <span className="zq-lp-drop" role="menu">
          <a role="menuitem" href={`${base}/${l.slug}/edit`}>
            Edit loop
          </a>
          <button type="button" role="menuitem" onClick={pick(onRun)}>
            Run a lap now
          </button>
          <form action={setStatusAction}>
            {ids}
            <input type="hidden" name="status" value={l.status === "active" ? "paused" : "active"} />
            <button type="submit" role="menuitem">
              {l.status === "active" ? "Pause loop" : l.status === "done" ? "Start again" : "Resume loop"}
            </button>
          </form>
          {rights.own &&
            (l.isPublic ? (
              <form action={setVisibilityAction}>
                {ids}
                <input type="hidden" name="visibility" value="private" />
                <button type="submit" role="menuitem">
                  Make private
                </button>
              </form>
            ) : (
              <button type="button" role="menuitem" onClick={pick(onShare)}>
                Make public
              </button>
            ))}
          <form action={duplicateAction}>
            {ids}
            <button type="submit" role="menuitem">
              Duplicate
            </button>
          </form>
          {rights.own && (
            <button type="button" role="menuitem" className="is-danger" onClick={pick(onDelete)}>
              Delete loop
            </button>
          )}
        </span>
      )}
    </span>
  );
}

function Share({ l, base, rights, shared }: { l: LoopCardData; base?: string; rights: CardRights; shared?: boolean }) {
  const [copied, setCopied] = useState(false);
  if (!l.isPublic && !shared) {
    return (
      <div className="zq-lp-run">
        <p>This loop is private. Make it public and anyone with the link can read it and copy it into their own Zeqqat.</p>
        <p>
          <b>They see:</b> its name, steps and AI instructions, and what the KPI is.
        </p>
        <p>
          <b>They don&rsquo;t see:</b> your laps, lessons, KPI numbers, values or which apps you connected.
        </p>
        {rights.own && base ? (
          <form action={setVisibilityAction} className="zq-lp-btns">
            <input type="hidden" name="loop_id" value={l.id} />
            <input type="hidden" name="base" value={base} />
            <input type="hidden" name="visibility" value="public" />
            <button type="submit" className="zq-action zq-action-primary">
              Make public
            </button>
          </form>
        ) : (
          <p>Only an owner of @{l.ns} can make it public.</p>
        )}
      </div>
    );
  }
  return (
    <div className="zq-lp-run">
      <p>Anyone with this link can read the loop and copy it.</p>
      <pre tabIndex={0}>{l.publicUrl}</pre>
      <div className="zq-lp-btns">
        {!shared && (
          <a className="zq-action" href={l.publicPath}>
            See public page
          </a>
        )}
        <button
          type="button"
          className="zq-action zq-action-primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(l.publicUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              // The link is on screen to select by hand.
            }
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}

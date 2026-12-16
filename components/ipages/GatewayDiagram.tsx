"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// The pillar's picture: your AIs on the left, Zeqqat in the middle, your
// apps on the right. Alive on purpose: the AI cards cycle through each
// maker's apps, the lines flow, it tilts a little with the mouse, the
// cards and the view can be dragged, and a line's end dropped on the app
// shows what a direct connection gives up. Zeqqat itself never moves.

export type DiagramAi = { name: string; logo: string; href?: string };
export type DiagramGroup = { maker: string; items: DiagramAi[] };
export type DiagramApp = { name: string; logo: string; href: string; detail: string; kind?: string };

type P = { x: number; y: number };

const CARD_W = 200;
const CARD_H = 52;
const ROW = 72;
const Z_W = 160;
const Z_H = 80;
const APP_W = 200;
const APP_H = 160;

// `note={false}` drops the line under the picture (the landing page has none).
export function GatewayDiagram({ groups, app, note = true }: { groups: DiagramGroup[]; app: DiagramApp; note?: boolean }) {
  const vpRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [hw, setHw] = useState(840);
  const [scale, setScale] = useState(1);
  const [tick, setTick] = useState(0);
  const [tilt, setTilt] = useState<P>({ x: 0, y: 0 });
  const [pan, setPan] = useState<P>({ x: 0, y: 0 });
  const [hand, setHand] = useState(false);
  const [panning, setPanning] = useState<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const [pos, setPos] = useState<Record<number, P>>({});
  const [dpos, setDpos] = useState<P | null>(null);
  const [card, setCard] = useState<{ k: number | "app"; dx: number; dy: number } | null>(null);
  const [moved, setMoved] = useState(false);
  const [wire, setWire] = useState<{ i: number; x: number; y: number } | null>(null);
  const [direct, setDirect] = useState<Record<number, boolean>>({});

  const H = 26 + ROW * (groups.length - 1) + 26;
  const mid = H / 2;

  // Fit the width to the box: the AIs stay left, Zeqqat and the app come in,
  // and below 700px the whole picture scales down.
  const fit = useCallback(() => {
    const vp = vpRef.current;
    if (!vp) return;
    const W = vp.clientWidth - 56;
    setHw(Math.max(700, Math.min(840, W)));
    setScale(Math.min(1, W / 700));
  }, []);
  useEffect(() => {
    fit();
    const ro = new ResizeObserver(fit);
    if (vpRef.current) ro.observe(vpRef.current);
    const t = setInterval(() => setTick((n) => n + 1), 500);
    return () => {
      ro.disconnect();
      clearInterval(t);
    };
  }, [fit]);

  const appX0 = hw - APP_W;
  const zx = Math.round((CARD_W + appX0) / 2 - Z_W / 2);
  const zy = mid - Z_H / 2;
  const D = dpos ?? { x: appX0, y: mid - APP_H / 2 };

  const local = (e: React.PointerEvent | PointerEvent): P => {
    const r = hostRef.current!.getBoundingClientRect();
    const k = r.width / hw;
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };

  const cards = groups.map((g, i) => {
    const P0 = pos[i] ?? { x: 0, y: ROW * i };
    // Hold 5s, then each maker's card turns over 2s after the one above,
    // and each name stays about 5s.
    const start = 10 + 4 * i;
    const cur = g.items.length > 1 && tick >= start ? (Math.floor((tick - start) / 12) + 1) % g.items.length : 0;
    const sx = P0.x + CARD_W;
    const sy = P0.y + CARD_H / 2;
    const isDirect = !!direct[i];
    const dragging = wire?.i === i;
    const end: P = dragging ? { x: wire!.x, y: wire!.y } : isDirect ? { x: D.x, y: D.y + 45 + 12 * i } : { x: zx, y: zy + 10 + (60 / Math.max(1, groups.length - 1)) * i };
    let d: string;
    if (isDirect && !dragging) {
      const c = sy < mid ? 20 : H - 20;
      d = `M ${sx} ${sy} C ${zx + 130} ${c} ${zx + 130} ${c} ${end.x} ${end.y}`;
    } else {
      const mx = (sx + end.x) / 2;
      d = `M ${sx} ${sy} C ${mx} ${sy} ${mx} ${end.y} ${end.x} ${end.y}`;
    }
    return { g, i, P0, cur, d, end, isDirect };
  });
  const directNames = cards.filter((c) => c.isDirect).map((c) => c.g.items[c.cur].name);
  const n = directNames.length;
  const list = n > 2 ? `${directNames.slice(0, -1).join(", ")} and ${directNames[n - 1]}` : directNames.join(" and ");
  const zdPath = `M ${zx + Z_W} ${mid} C ${(zx + Z_W + D.x) / 2} ${mid} ${(zx + Z_W + D.x) / 2} ${D.y + APP_H / 2} ${D.x} ${D.y + APP_H / 2}`;

  function onDown(e: React.PointerEvent) {
    if (wire || card) return;
    if (!hand && (e.target as HTMLElement).closest("a,button")) return;
    setPanning({ sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y });
  }
  function onMove(e: React.PointerEvent) {
    const r = vpRef.current!.getBoundingClientRect();
    setTilt({ x: ((e.clientX - r.left) / r.width - 0.5) * 2, y: ((e.clientY - r.top) / r.height - 0.5) * 2 });
    if (panning) setPan({ x: panning.ox + e.clientX - panning.sx, y: panning.oy + e.clientY - panning.sy });
    if (wire) setWire({ ...wire, ...local(e) });
    if (card) {
      const p = local(e);
      const q = { x: Math.round(p.x - card.dx), y: Math.round(p.y - card.dy) };
      if (card.k === "app") setDpos(q);
      else setPos((old) => ({ ...old, [card.k as number]: q }));
      setMoved(true);
    }
  }
  function onUp(e: React.PointerEvent) {
    if (panning) return setPanning(null);
    if (card) return setCard(null);
    if (!wire) return;
    const p = local(e);
    const next = { ...direct };
    if (p.x >= D.x - 20 && p.x <= D.x + APP_W + 20 && p.y >= D.y - 10 && p.y <= D.y + APP_H + 10) next[wire.i] = true;
    else if (p.x >= zx - 20 && p.x <= zx + Z_W + 20 && p.y >= zy - 16 && p.y <= zy + Z_H + 16) delete next[wire.i];
    setDirect(next);
    setWire(null);
  }
  function onLeave() {
    setWire(null);
    setPanning(null);
    setCard(null);
    setTilt({ x: 0, y: 0 });
  }
  function grabCard(e: React.PointerEvent, k: number | "app", at: P) {
    if (hand) return;
    e.stopPropagation();
    e.preventDefault();
    const p = local(e);
    setCard({ k, dx: p.x - at.x, dy: p.y - at.y });
    setMoved(false);
  }
  const noClickAfterDrag = (e: React.MouseEvent) => {
    if (moved) e.preventDefault();
  };

  return (
    <div>
      <div
        ref={vpRef}
        className="ip-vp"
        data-hand={hand || undefined}
        data-panning={panning ? "" : undefined}
        style={{ height: Math.round(H * scale + 68) }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={onLeave}
      >
        <div
          ref={hostRef}
          className="ip-host"
          style={{
            width: hw,
            height: H,
            transition: panning || card ? "none" : undefined,
            transform: `translate(${pan.x}px,${pan.y}px) scale(${scale.toFixed(3)}) perspective(1100px) rotateY(${(tilt.x * 3).toFixed(2)}deg) rotateX(${(-tilt.y * 3).toFixed(2)}deg)`,
          }}
        >
          <svg className="ip-wires" width={hw} height={H} viewBox={`0 0 ${hw} ${H}`} aria-hidden="true">
            {cards.map((c) => (
              <path key={c.i} d={c.d} className={c.isDirect ? "ip-wire ip-wire-direct" : "ip-wire ip-flow"} />
            ))}
            <path d={zdPath} className="ip-wire ip-wire-main ip-flow" />
          </svg>
          {cards.map((c) => {
            const it = c.g.items[c.cur];
            return (
              <a
                key={c.i}
                href={it.href ?? "#ais"}
                draggable={false}
                className="ip-node ip-ai"
                style={{ left: c.P0.x, top: c.P0.y, width: CARD_W, height: CARD_H }}
                onPointerDown={(e) => grabCard(e, c.i, c.P0)}
                onClick={noClickAfterDrag}
              >
                {c.g.items.map((x, j) => (
                  <span key={x.name} className="ip-ai-item" style={{ opacity: j === c.cur ? 1 : 0 }} aria-hidden={j !== c.cur}>
                    <span className="ip-tile">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={x.logo} alt="" draggable={false} />
                    </span>
                    <span>{x.name}</span>
                  </span>
                ))}
              </a>
            );
          })}
          <div className="ip-node ip-z" style={{ left: zx, top: zy, width: Z_W, height: Z_H }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/zeqqat-square.svg" alt="" draggable={false} />
            <span>
              <b>Zeqqat</b>
              <small>One connection</small>
            </span>
          </div>
          <a
            href={app.href}
            draggable={false}
            className="ip-node ip-app"
            style={{ left: D.x, top: D.y, width: APP_W, height: APP_H }}
            onPointerDown={(e) => grabCard(e, "app", D)}
            onClick={noClickAfterDrag}
          >
            <span className="ip-tile ip-tile-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={app.logo} alt="" draggable={false} />
            </span>
            <b>{app.name}</b>
            <small>{app.kind ?? "MCP server"}</small>
            <small className="ip-mono">{app.detail}</small>
          </a>
          <svg className="ip-wires ip-handles" width={hw} height={H} viewBox={`0 0 ${hw} ${H}`}>
            {cards.map((c) => (
              <circle
                key={c.i}
                cx={c.end.x}
                cy={c.end.y}
                r={7}
                role="button"
                aria-label={`Drag the end of ${c.g.maker}'s line`}
                className={c.isDirect ? "ip-handle ip-handle-direct" : "ip-handle"}
                onPointerDown={(e) => {
                  if (hand) return;
                  e.stopPropagation();
                  e.preventDefault();
                  setWire({ i: c.i, ...local(e) });
                }}
              />
            ))}
          </svg>
        </div>
        <div className="ip-tools">
          <button type="button" aria-pressed={!hand} aria-label="Select and connect" onClick={() => setHand(false)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 3 L19 12 L12 13.5 L9 20 Z" />
            </svg>
          </button>
          <button type="button" aria-pressed={hand} aria-label="Hand tool: drag to move" onClick={() => setHand(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V13M8 13v-2.5a1.5 1.5 0 0 0-3 0V14c0 4 3 7 7 7h1c3.5 0 6-2.7 6-6.2V9.5a1.5 1.5 0 0 0-3 0" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Reset view"
            onClick={() => {
              setPan({ x: 0, y: 0 });
              setPos({});
              setDpos(null);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
            </svg>
          </button>
        </div>
      </div>
      {note && (
        <p className="ip-diagram-note" aria-live="polite">
          {n === 0 ? (
            <>Drag the cards or empty space to move things around. Drag a line&apos;s end from Zeqqat onto {app.name} to compare a direct connection.</>
          ) : (
            <>
              <b>
                {n === 1
                  ? `${list} connects straight to ${app.name}'s MCP server. That works.`
                  : `${list} each connect straight to ${app.name}'s MCP server, so you now set up and manage ${n} separate connections.`}
              </b>{" "}
              {n === 1
                ? "Through Zeqqat you also pick which tools each agent can use, your agent sees secrets only as handles, and every call is logged."
                : "Through Zeqqat they share one connection: one place to pick which tools each agent can use, and one log of every call."}{" "}
              <button type="button" className="ip-textbtn" onClick={() => setDirect({})}>
                Put it back
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}

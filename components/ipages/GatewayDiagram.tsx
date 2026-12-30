"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GridApp } from "../../lib/app-grid";

// The picture: your AIs on the left, Zeqqat in the middle, the apps you can
// connect in a grid on the right (top to bottom on narrow screens). The AI
// cards cycle through each maker's apps and the lines flow. The grid is
// there to play with: drag it by its empty space and Zeqqat's line follows;
// drag an app and the others make room. A refresh puts everything back.

export type DiagramAi = { name: string; logo: string; href?: string };
export type DiagramGroup = { maker: string; items: DiagramAi[] };

type Drag = {
  id: number;
  app: string | null; // null while the whole grid moves
  x: number;
  y: number;
  startX: number;
  startY: number;
  grabX: number;
  grabY: number;
  touch: boolean;
  on: boolean;
  hold?: ReturnType<typeof setTimeout>;
};

const HOLD_MS = 280; // a finger rests this long before it drags, so a swipe still scrolls
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function curve(down: boolean, x: number, y: number, X: number, Y: number) {
  const mx = (x + X) / 2;
  const my = (y + Y) / 2;
  return down ? `M ${x} ${y} C ${x} ${my} ${X} ${my} ${X} ${Y}` : `M ${x} ${y} C ${mx} ${y} ${mx} ${Y} ${X} ${Y}`;
}

export function GatewayDiagram({ groups, apps, addHref }: { groups: DiagramGroup[]; apps: GridApp[]; addHref: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const zeqqat = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const aiRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const tiles = useRef(new Map<string, HTMLLIElement>());
  const before = useRef<Map<string, [number, number]> | null>(null);
  const drag = useRef<Drag | null>(null);
  const moved = useRef({ x: 0, y: 0 });

  const [tick, setTick] = useState(0);
  const [order, setOrder] = useState(() => apps.map((a) => a.slug));
  const [lines, setLines] = useState<string[]>([]);

  // The lines join wherever the boxes really are.
  const draw = useCallback(() => {
    if (!stage.current || !zeqqat.current || !panel.current) return;
    const o = stage.current.getBoundingClientRect();
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { l: r.left - o.left - 1, t: r.top - o.top - 1, w: r.width, h: r.height };
    };
    const z = box(zeqqat.current);
    const p = box(panel.current);
    const ais = aiRefs.current.filter((el) => el !== null).map(box);
    // Stacked: Zeqqat is below every AI, not beside them.
    const down = ais.every((a) => z.t >= a.t + a.h);
    const step = (i: number, room: number) => (room / Math.max(1, ais.length - 1)) * i;
    setLines([
      ...ais.map((a, i) =>
        down
          ? curve(true, a.l + a.w / 2, a.t + a.h, z.l + 38 + step(i, z.w - 76), z.t)
          : curve(false, a.l + a.w, a.t + a.h / 2, z.l, z.t + 10 + step(i, z.h - 20)),
      ),
      down ? curve(true, z.l + z.w / 2, z.t + z.h, p.l + p.w / 2, p.t) : curve(false, z.l + z.w, z.t + z.h / 2, p.l, p.t + p.h / 2),
    ]);
  }, []);

  useEffect(() => {
    const ro = new ResizeObserver(draw);
    if (stage.current) ro.observe(stage.current);
    const t = setInterval(() => setTick((n) => n + 1), 500);
    return () => {
      ro.disconnect();
      clearInterval(t);
    };
  }, [draw]);

  // The dragged app sits under the pointer, wherever its place in the grid is.
  const follow = useCallback(() => {
    const d = drag.current;
    const el = d?.app ? tiles.current.get(d.app) : null;
    if (!d || !el || !grid.current) return;
    const g = grid.current.getBoundingClientRect();
    el.style.transform = `translate(${d.x - g.left - d.grabX - el.offsetLeft}px, ${d.y - g.top - d.grabY - el.offsetTop}px)`;
  }, []);

  // After the order changed, the others slide from where they were.
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (!was) return;
    follow();
    if (calm()) return;
    for (const [slug, el] of tiles.current) {
      const at = was.get(slug);
      if (!at || slug === drag.current?.app) continue;
      const [dx, dy] = [at[0] - el.offsetLeft, at[1] - el.offsetTop];
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "ease-out" });
    }
  }, [order, follow]);

  useEffect(() => {
    const el = panel.current;
    if (!el) return;

    const begin = () => {
      const d = drag.current;
      if (!d) return;
      d.on = true;
      const tile = d.app ? tiles.current.get(d.app) : null;
      if (!tile) return el.setAttribute("data-moving", "");
      const g = grid.current!.getBoundingClientRect();
      d.grabX = d.startX - g.left - tile.offsetLeft;
      d.grabY = d.startY - g.top - tile.offsetTop;
      tile.setAttribute("data-dragging", "");
      follow();
    };

    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (e.button || drag.current || target.closest("a")) return;
      const app = target.closest<HTMLElement>("[data-app]")?.dataset.app ?? null;
      const touch = e.pointerType === "touch";
      // Grabbing the whole grid counts from where it has been moved to.
      drag.current = { id: e.pointerId, app, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, grabX: moved.current.x, grabY: moved.current.y, touch, on: false };
      if (touch) drag.current.hold = setTimeout(begin, HOLD_MS);
    };

    const onMove = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.id) return;
      d.x = e.clientX;
      d.y = e.clientY;
      if (!d.on) {
        const far = Math.hypot(d.x - d.startX, d.y - d.startY);
        if (d.touch) {
          if (far > 8) {
            clearTimeout(d.hold);
            drag.current = null;
          }
          return;
        }
        if (far < 4) return;
        begin();
      }
      if (!d.app) {
        // The grid stays inside the picture.
        const s = stage.current!.getBoundingClientRect();
        const b = el.getBoundingClientRect();
        const home = { x: b.left - moved.current.x, y: b.top - moved.current.y };
        const keep = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
        moved.current = {
          x: keep(d.grabX + d.x - d.startX, s.left + 6 - home.x, s.right - 6 - b.width - home.x),
          y: keep(d.grabY + d.y - d.startY, s.top + 6 - home.y, s.bottom - 6 - b.height - home.y),
        };
        el.style.transform = `translate(${moved.current.x}px, ${moved.current.y}px)`;
        draw();
        return;
      }
      const g = grid.current!.getBoundingClientRect();
      const [x, y] = [d.x - g.left, d.y - g.top];
      const over = [...tiles.current].find(
        ([slug, t]) => slug !== d.app && x >= t.offsetLeft && x < t.offsetLeft + t.offsetWidth && y >= t.offsetTop && y < t.offsetTop + t.offsetHeight,
      )?.[0];
      if (over && !before.current) {
        before.current = new Map([...tiles.current].map(([slug, t]) => [slug, [t.offsetLeft, t.offsetTop]]));
        const app = d.app;
        setOrder((old) => {
          const next = old.filter((s) => s !== app);
          next.splice(old.indexOf(over), 0, app);
          return next;
        });
      }
      follow();
    };

    const onUp = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.id) return;
      clearTimeout(d.hold);
      drag.current = null;
      el.removeAttribute("data-moving");
      const tile = d.app ? tiles.current.get(d.app) : null;
      if (!d.on || !tile) return;
      const from = tile.style.transform;
      tile.style.transform = "";
      tile.removeAttribute("data-dragging");
      if (!calm()) tile.animate([{ transform: from }, { transform: "none" }], { duration: 180, easing: "ease-out" });
    };

    // Once a finger drags, the page underneath stays still.
    const onTouchMove = (e: TouchEvent) => {
      if (drag.current?.on) e.preventDefault();
    };
    const onMenu = (e: Event) => {
      if (drag.current?.touch) e.preventDefault();
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("contextmenu", onMenu);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      clearTimeout(drag.current?.hold);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("contextmenu", onMenu);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [draw, follow]);

  return (
    <div ref={stage} className="ip-vp ip-stage">
      <svg className="ip-wires" aria-hidden="true">
        {lines.map((d, i) => (
          <path key={i} d={d} className={i === lines.length - 1 ? "ip-wire ip-wire-main ip-flow" : "ip-wire ip-flow"} />
        ))}
      </svg>
      <div className="ip-ais">
        {groups.map((g, i) => {
          // Hold 5s, then each maker's card turns over 2s after the one
          // above, and each name stays about 5s.
          const start = 10 + 4 * i;
          const cur = g.items.length > 1 && tick >= start ? (Math.floor((tick - start) / 12) + 1) % g.items.length : 0;
          return (
            <a
              key={g.maker}
              ref={(el) => {
                aiRefs.current[i] = el;
              }}
              href={g.items[cur].href ?? "/i/mcp-gateway#ais"}
              aria-label={g.items[cur].name}
              className="ip-node ip-ai"
            >
              {g.items.map((x, j) => (
                <span key={x.name} className="ip-ai-item" style={{ opacity: j === cur ? 1 : 0 }} aria-hidden={j !== cur}>
                  <span className="ip-tile">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={x.logo} alt="" draggable={false} />
                  </span>
                  <span className="ip-ai-name">{x.name}</span>
                </span>
              ))}
            </a>
          );
        })}
      </div>
      <div ref={zeqqat} className="ip-node ip-z">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/zeqqat-square.svg" alt="" draggable={false} />
        <span>
          <b>Zeqqat</b>
          <small>One connection</small>
        </span>
      </div>
      <div ref={panel} className="ip-apps">
        <ul ref={grid} aria-label="Apps you can connect">
          {order.map((slug) => {
            const a = apps.find((x) => x.slug === slug)!;
            return (
              <li
                key={slug}
                data-app={slug}
                ref={(el) => {
                  if (el) tiles.current.set(slug, el);
                  else tiles.current.delete(slug);
                }}
              >
                <span className={a.full ? "ip-app-logo ip-app-full" : "ip-app-logo"}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.logo} alt="" draggable={false} />
                </span>
                {a.name}
              </li>
            );
          })}
          <li className="ip-app-any">
            <a href={addHref} draggable={false}>
              <span className="ip-app-logo" aria-hidden="true">
                +
              </span>
              Any app with an API
            </a>
          </li>
        </ul>
      </div>
    </div>
  );
}

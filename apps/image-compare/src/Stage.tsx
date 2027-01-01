import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  frame,
  navigate,
  paintMarks,
  paintPhoto,
  resolveCamera,
  touches,
  world,
  type Photos,
  type Size,
} from "./drawing.ts";
import { clamp, type Point, type Settings, type Stroke, type Tool, type View } from "./project.ts";
import { Icon } from "./icons.tsx";

type Gesture =
  | { type: "move"; anchor: Point }
  | { type: "pinch"; anchor: Point; ratio: number }
  | { type: "draw"; stroke: Stroke; hit: boolean }
  | { type: "whole"; kept: Stroke[]; last: Point };

type Props = {
  images: Photos;
  settings: Settings;
  tool: Tool;
  visible: boolean;
  update: (change: Partial<Settings>) => void;
  edit: (strokes: Stroke[]) => void;
  children?: ReactNode;
};

const views = { all: "전체", face: "얼굴", eyes: "눈", mouth: "코와 입" };
export function Stage({ images, settings: s, tool, visible, update, edit, children }: Props) {
  const base = useRef<HTMLCanvasElement>(null);
  const ink = useRef<HTMLCanvasElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const points = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const [box, setBox] = useState<Size>({ w: 1, h: 1 });
  const size = frame(images);
  const camera = resolveCamera(s, size, box);
  const { scale, cx, cy } = camera;
  const center = { x: box.w / 2, y: box.h / 2 };
  const ready = !!(images.ref || images.model);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setBox({ w: width, h: height });
    });
    observer.observe(ink.current!);
    return () => observer.disconnect();
  }, []);

  function prepare(canvas: HTMLCanvasElement) {
    const ratio = Math.min(2, window.devicePixelRatio);
    const w = Math.round(box.w * ratio),
      h = Math.round(box.h * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d")!;
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.setTransform(
      scale * ratio,
      0,
      0,
      scale * ratio,
      w / 2 - cx * scale * ratio,
      h / 2 - cy * scale * ratio,
    );
    ctx.beginPath();
    ctx.rect(0, 0, size.w, size.h);
    ctx.clip();
    return ctx;
  }
  function repaint(strokes = s.strokes) {
    const ctx = prepare(ink.current!);
    if (visible) paintMarks(ctx, strokes);
    ctx.restore();
  }
  useLayoutEffect(() => {
    const ctx = prepare(base.current!);
    if (ready) paintPhoto(ctx, images, s);
    ctx.restore();
  }, [images.ref, images.model, s.ref, s.model, box, cx, cy, scale]);
  useLayoutEffect(() => {
    repaint();
  }, [box, cx, cy, scale, visible, s.strokes, size.w, size.h]);

  function zoom(factor: number, at = center) {
    if (ready && !points.current.size)
      update(navigate(scale * factor, world(at, camera, box), at, size, box));
  }
  function local(e: MouseEvent | PointerEvent) {
    const rect = ink.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  useEffect(() => {
    const canvas = ink.current!;
    function wheel(e: WheelEvent) {
      if (!ready) return;
      e.preventDefault();
      zoom(Math.exp(-clamp(e.deltaY, -200, 200) * 0.002), local(e));
    }
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  });

  function pair() {
    const [a, b] = points.current.values();
    return {
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (!ready || e.button > 1 || points.current.size >= 2) return;
    const at = local(e);
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    points.current.set(e.pointerId, at);
    if (points.current.size === 2) {
      const { mid, distance } = pair();
      repaint();
      cursor.current!.hidden = true;
      gesture.current = { type: "pinch", anchor: world(mid, camera, box), ratio: scale / distance };
      return;
    }
    const p = world(at, camera, box);
    if (tool === "move" || e.button === 1 || !visible) {
      gesture.current = { type: "move", anchor: p };
      return;
    }
    if (p.x < 0 || p.x > size.w || p.y < 0 || p.y > size.h) return;
    gesture.current =
      tool === "erase" && s.whole
        ? { type: "whole", kept: s.strokes, last: p }
        : {
            type: "draw",
            hit: false,
            stroke: {
              kind: tool,
              width: (tool === "erase" ? s.eraser : s.width) / scale,
              color: s.color,
              points: [p],
            },
          };
    move(e);
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const at = local(e);
    const g = gesture.current;
    const ring = cursor.current!;
    ring.hidden = !visible || tool !== "erase" || g?.type === "pinch";
    ring.style.transform = "translate(" + (at.x - s.eraser / 2) + "px," + (at.y - s.eraser / 2) + "px)";
    if (!points.current.has(e.pointerId)) return;
    points.current.set(e.pointerId, at);
    if (!g) return;
    if (g.type === "pinch") {
      const { mid, distance } = pair();
      update(navigate(g.ratio * distance, g.anchor, mid, size, box));
    } else if (g.type === "move") {
      update(navigate(scale, g.anchor, at, size, box));
    } else {
      const p = world(at, camera, box);
      if (g.type === "whole") {
        const dx = p.x - g.last.x,
          dy = p.y - g.last.y;
        const radius = s.eraser / 2 / scale;
        const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / radius));
        for (let i = 1; i <= n; i++) {
          const q = { x: g.last.x + (dx * i) / n, y: g.last.y + (dy * i) / n };
          g.kept = g.kept.filter((stroke) => !touches(stroke, q, radius));
        }
        g.last = p;
        repaint(g.kept);
      } else {
        const pts = g.stroke.points;
        if (g.stroke.kind === "erase" && !g.hit) {
          const last = pts.at(-1)!;
          const radius = g.stroke.width / 2;
          const steps = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / radius));
          for (let i = 1; i <= steps && !g.hit; i++) {
            const q = {
              x: last.x + ((p.x - last.x) * i) / steps,
              y: last.y + ((p.y - last.y) * i) / steps,
            };
            g.hit = s.strokes.some((stroke) => touches(stroke, q, radius));
          }
        }
        if (g.stroke.kind === "arrow") pts[1] = p;
        else if (Math.hypot(p.x - pts.at(-1)!.x, p.y - pts.at(-1)!.y) * scale > 0.4) pts.push(p);
        repaint([...s.strokes, g.stroke]);
      }
    }
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (!points.current.has(e.pointerId)) return;
    const g = gesture.current;
    const cancelled = e.type !== "pointerup";
    if (!cancelled && (g?.type === "whole" || g?.type === "draw")) move(e);
    points.current.delete(e.pointerId);
    gesture.current = null;
    if (e.pointerType !== "mouse") cursor.current!.hidden = true;
    if (cancelled) return repaint();
    if (g?.type === "draw") {
      if (g.stroke.kind === "erase" && !g.hit) return repaint();
      edit([...s.strokes, g.stroke]);
    } else if (g?.type === "whole" && g.kept.length !== s.strokes.length) {
      edit(g.kept.some((stroke) => stroke.kind !== "erase") ? g.kept : []);
    }
  }
  return (
    <main className="workspace">
      <div className="stage">
        <canvas ref={base} id="photo" aria-hidden="true" />
        <canvas
          ref={ink}
          id="ink"
          aria-label="그림에 표시하기"
          tabIndex={0}
          className={!visible ? "move" : tool}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
          onPointerLeave={() => {
            cursor.current!.hidden = true;
          }}
        />
        <div hidden ref={cursor} className="ring-cursor" style={{ width: s.eraser, height: s.eraser }} />
        {children}
      </div>
      <footer className="flex items-center justify-between gap-1">
        <div className="flex gap-1" role="group" aria-label="확대 위치">
          {Object.entries(views).map(([name, label]) => (
            <button
              key={name}
              disabled={!ready}
              data-view={name}
              aria-pressed={s.view === name}
              onClick={() => update({ view: name as View })}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="hint">휠로 확대　/　스페이스 바를 누르고 이동</span>
        <div className="zoom flex items-center">
          <button id="minus" aria-label="축소" onClick={() => zoom(1 / 1.25)} disabled={!ready}>
            <Icon name="minus" />
          </button>
          <output id="zoomValue">{ready ? Math.round(scale * 100) + "%" : "—"}</output>
          <button id="plus" aria-label="확대" onClick={() => zoom(1.25)} disabled={!ready}>
            <Icon name="plus" />
          </button>
        </div>
      </footer>
    </main>
  );
}

import { getCurrentWindow } from "@tauri-apps/api/window";
import { motion } from "motion/react";
import { useEffect, useState, type PointerEvent } from "react";

import { cancelSelection, listWindows, readOverlayFrame, startRecording, type OverlayFrame, type ScreenRect, type Target, type WindowTarget } from "./commands";

/** 오버레이 창 안의 CSS 픽셀 좌표 */
type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

/** 누른 뒤 이만큼 움직여야 클릭이 아니라 드래그로 본다 */
const DRAG_THRESHOLD = 4;

type Gesture = { kind: "idle" } | { kind: "pressing"; start: Point } | { kind: "dragging"; start: Point; current: Point };

export function Overlay({ id }: { id: number }) {
  const [frame, setFrame] = useState<OverlayFrame | null>(null);
  const [targets, setTargets] = useState<WindowTarget[]>([]);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [gesture, setGesture] = useState<Gesture>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const overlay = getCurrentWindow();
    let geometryRequest = 0;
    let windowsRequest = 0;
    const fail = (reason: unknown) => active && setError(String(reason));
    const refreshFrame = async () => {
      const request = ++geometryRequest;
      try {
        const next = await readOverlayFrame();
        if (active && request === geometryRequest) setFrame(next);
      } catch (reason) {
        if (request === geometryRequest) fail(reason);
      }
    };
    const refreshDesktop = async () => {
      if (!active) return;
      const request = ++windowsRequest;
      setGesture({ kind: "idle" });
      setCursor(null);
      setTargets([]);
      void refreshFrame();
      try {
        const next = await listWindows();
        if (active && request === windowsRequest) setTargets(next);
      } catch (reason) {
        if (request === windowsRequest) fail(reason);
      }
    };
    const subscriptions = [
      overlay.onMoved(refreshFrame),
      overlay.onScaleChanged(refreshFrame),
      overlay.listen("desktop-changed", refreshDesktop),
    ];
    void Promise.all(subscriptions).then(refreshDesktop, fail);
    return () => {
      active = false;
      subscriptions.forEach((subscription) => void subscription.then((stop) => stop(), fail));
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") void cancelSelection(id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [id]);

  const windows = frame ? targets.map((target) => ({ id: target.id, box: toLocal(target.bounds, frame) })) : [];
  const hovered = gesture.kind === "dragging" || !cursor ? undefined : windows.find((w) => contains(w.box, cursor));
  const hole = gesture.kind === "dragging" ? boxBetween(gesture.start, gesture.current) : hovered?.box;

  const begin = (target: Target) => {
    setError(null);
    startRecording(id, target).catch((reason) => setError(String(reason)));
  };

  const onPointerDown = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setGesture({ kind: "pressing", start: pointOf(event) });
  };

  const onPointerMove = (event: PointerEvent) => {
    const point = pointOf(event);
    setCursor(point);
    if (gesture.kind === "pressing" && distance(gesture.start, point) >= DRAG_THRESHOLD) {
      setGesture({ kind: "dragging", start: gesture.start, current: point });
    } else if (gesture.kind === "dragging") {
      setGesture({ kind: "dragging", start: gesture.start, current: point });
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    const finished = gesture;
    setGesture({ kind: "idle" });
    if (!frame) return;
    const end = pointOf(event);
    if (finished.kind !== "idle" && distance(finished.start, end) >= DRAG_THRESHOLD) {
      const rect = toScreen(boxBetween(finished.start, end), frame);
      if (rect.width >= 2 && rect.height >= 2) begin({ kind: "region", rect });
    } else if (finished.kind === "pressing") {
      const target = windows.find((w) => contains(w.box, end));
      if (target) begin({ kind: "window", id: target.id });
    }
  };

  const dragSize = gesture.kind === "dragging" ? boxBetween(gesture.start, gesture.current) : null;

  return (
    <div
      className="fixed inset-0 cursor-crosshair select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onLostPointerCapture={() => setGesture({ kind: "idle" })}
      onPointerCancel={() => setGesture({ kind: "idle" })}
    >
      <motion.div
        className="pointer-events-none absolute left-0 top-0"
        style={{
          boxShadow: "0 0 0 100vmax var(--dim)",
          outline: hole ? "1px solid var(--hole-line)" : "none",
        }}
        initial={false}
        animate={hole ?? { x: cursor?.x ?? 0, y: cursor?.y ?? 0, width: 0, height: 0 }}
        // 드래그 중에는 손을 그대로 따라가고, 창 사이를 옮겨 다닐 때만 한 덩어리로 옮겨 간다.
        transition={gesture.kind === "dragging" ? { duration: 0 } : { type: "spring", visualDuration: 0.25, bounce: 0.15 }}
      />
      {dragSize && cursor && frame && (
        <div
          className="pointer-events-none absolute rounded-[6px] bg-[#101318] px-2 text-[14px] leading-[24px] text-[#eceef2] tabular-nums"
          style={{ left: cursor.x + 16, top: cursor.y + 16 }}
        >
          {Math.round(dragSize.width * frame.pixelsPerPoint)} × {Math.round(dragSize.height * frame.pixelsPerPoint)}
        </div>
      )}
      {error && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 rounded-[6px] bg-surface px-4 py-2 text-danger">
          {error}
        </div>
      )}
    </div>
  );
}

function pointOf(event: PointerEvent): Point {
  return { x: event.clientX, y: event.clientY };
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function contains(box: Box, point: Point) {
  return point.x >= box.x && point.x < box.x + box.width && point.y >= box.y && point.y < box.y + box.height;
}

function boxBetween(a: Point, b: Point): Box {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

function toLocal(rect: ScreenRect, frame: OverlayFrame): Box {
  const scale = frame.unitsPerPoint;
  return {
    x: (rect.left - frame.left) / scale,
    y: (rect.top - frame.top) / scale,
    width: rect.width / scale,
    height: rect.height / scale,
  };
}

function toScreen(box: Box, frame: OverlayFrame): ScreenRect {
  const scale = frame.unitsPerPoint;
  const left = Math.round(frame.left + box.x * scale);
  const top = Math.round(frame.top + box.y * scale);
  return {
    left,
    top,
    width: Math.round(frame.left + (box.x + box.width) * scale) - left,
    height: Math.round(frame.top + (box.y + box.height) * scale) - top,
  };
}

import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";

type Size = { width: number; height: number };
type Position = { zoom: number; x: number; y: number };
const fit: Position = { zoom: 1, x: 0, y: 0 };
const maxZoom = 16;

function clamp(value: number, limit: number) {
  return Math.max(-limit, Math.min(limit, value));
}

function layout(position: Position, image: Size, space: Size) {
  const scale = Math.min(space.width / image.width, space.height / image.height) * position.zoom;
  const width = image.width * scale;
  const height = image.height * scale;
  const x = clamp(position.x, Math.max(0, (width - space.width) / 2));
  const y = clamp(position.y, Math.max(0, (height - space.height) / 2));
  return { scale, width, height, x, y, left: (space.width - width) / 2 + x, top: (space.height - height) / 2 + y };
}

export function useImageViewport(image: Size, dragToPan: boolean, busy = false) {
  const workspace = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState<Size>({ width: 0, height: 0 });
  const [position, setPosition] = useState(fit);
  const geometry = layout(position, image, space);

  function changeZoom(factor: number, clientX?: number, clientY?: number) {
    const rect = workspace.current?.getBoundingClientRect();
    if (busy || !rect) return;
    const anchorX = clientX === undefined ? 0 : clientX - rect.left - rect.width / 2;
    const anchorY = clientY === undefined ? 0 : clientY - rect.top - rect.height / 2;
    setPosition(previous => {
      const zoom = Math.min(maxZoom, Math.max(1, previous.zoom * factor));
      const ratio = zoom / previous.zoom;
      const current = layout(previous, image, space);
      const next = layout({ zoom, x: anchorX + (current.x - anchorX) * ratio,
        y: anchorY + (current.y - anchorY) * ratio }, image, space);
      return { zoom, x: next.x, y: next.y };
    });
  }

  const pan = useEffectEvent((dx: number, dy: number) => {
    setPosition(previous => {
      const current = layout(previous, image, space);
      const next = layout({ zoom: previous.zoom, x: current.x + dx, y: current.y + dy }, image, space);
      return { zoom: previous.zoom, x: next.x, y: next.y };
    });
  });
  const zoomAt = useEffectEvent(changeZoom);
  const canNavigate = useEffectEvent(() => !busy);
  const canDrag = useEffectEvent((event: PointerEvent) =>
    !busy && position.zoom > 1 && event.isPrimary && (event.button === 1 || (event.button === 0 && dragToPan)));

  useLayoutEffect(() => {
    const element = workspace.current!;
    const observer = new ResizeObserver(([entry]) => {
      setSpace({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    const controls = (event: Event) => event.target instanceof Element && !!event.target.closest(".memo, .selection-bar");
    let pinch: number | null = null;
    let drag: { pointer: number; x: number; y: number } | null = null;
    function wheel(event: WheelEvent) {
      if (controls(event)) return;
      event.preventDefault();
      if (!canNavigate() || drag || pinch !== null) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? element.clientHeight : 1;
      const dy = event.deltaY * unit;
      if (event.ctrlKey || event.metaKey) {
        zoomAt(2 ** (-clamp(dy, 240) / 240), event.clientX, event.clientY);
      } else {
        pan(-(event.deltaX * unit || (event.shiftKey ? dy : 0)), event.shiftKey ? 0 : -dy);
      }
    }
    function gesture(event: Event) {
      if (controls(event)) return;
      event.preventDefault();
      const { scale, clientX, clientY } = event as MouseEvent & { scale: number };
      if (event.type === "gesturestart") pinch = 1;
      if (pinch !== null && !drag && canNavigate() && Number.isFinite(scale) && scale > 0) {
        zoomAt(scale / pinch, clientX, clientY);
        pinch = scale;
      }
      if (event.type === "gestureend") pinch = null;
    }
    function down(event: PointerEvent) {
      if (controls(event) || drag || !canDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      element.setPointerCapture(event.pointerId);
      element.dataset.panning = "true";
      drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
    }
    function move(event: PointerEvent) {
      if (drag?.pointer !== event.pointerId || !drag) return;
      pan(event.clientX - drag.x, event.clientY - drag.y);
      drag.x = event.clientX;
      drag.y = event.clientY;
    }
    function end(event: PointerEvent) {
      if (drag?.pointer !== event.pointerId) return;
      drag = null;
      delete element.dataset.panning;
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    }
    const listeners = new AbortController();
    const options = { passive: false, signal: listeners.signal };
    element.addEventListener("wheel", wheel, options);
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) element.addEventListener(type, gesture, options);
    element.addEventListener("pointerdown", down, { ...options, capture: true });
    element.addEventListener("pointermove", move, options);
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) element.addEventListener(type, end, options);
    return () => { listeners.abort(); observer.disconnect(); };
  }, []);

  return { workspace, space, ...geometry, zoom: position.zoom, maxZoom, changeZoom, reset: () => setPosition(fit) };
}

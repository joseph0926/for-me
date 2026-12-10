// 두 이미지 비교. 나란히 보기와 슬라이더 비교(두 이미지를 겹쳐 세로 막대를 끌어 한쪽씩 드러냄) 두 방식이다.
// 두 이미지는 같은 배율과 위치를 함께 쓴다. 해상도가 달라도 화면에 맞춘 크기를 기준으로 배율을 곱해 같은 자리가 겹친다.
import { motion } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  type Dispatch,
  type SetStateAction,
} from "react";

import { useImageGestures } from "../imageGestures";
import { formatBytes } from "../format";
import type { MediaItem } from "../library";
import { ChevronLeft, SwapIcon } from "./Icons";

type Mode = "side" | "slider";

// zoom은 화면에 맞춘 크기에 곱하는 배율, x와 y는 무대 가운데에서 민 거리(px)다.
interface View {
  zoom: number;
  x: number;
  y: number;
}

const fitView: View = { zoom: 1, x: 0, y: 0 };
const maxZoom = 8;
const stagePadding = 24;
const ease = [0.215, 0.61, 0.355, 1] as const;

const modes: { mode: Mode; label: string }[] = [
  { mode: "side", label: "나란히" },
  { mode: "slider", label: "슬라이더" },
];

export function Compare({ items, onClose }: { items: [MediaItem, MediaItem]; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("side");
  const [swapped, setSwapped] = useState(false);
  const [view, setView] = useState<View>(fitView);
  // 슬라이더 막대의 자리(무대 폭의 비율). 왼쪽이 A, 오른쪽이 B다.
  const [split, setSplit] = useState(0.5);
  const [a, b] = swapped ? [items[1], items[0]] : items;

  const changeMode = (next: Mode) => {
    setMode(next);
    setView(fitView);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "0") setView(fitView);
      else if (event.key === "x" || event.key === "X") setSwapped((value) => !value);
      else if (mode === "slider" && event.key === "ArrowLeft") setSplit((value) => Math.max(0, value - 0.05));
      else if (mode === "slider" && event.key === "ArrowRight") setSplit((value) => Math.min(1, value + 0.05));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, onClose]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="두 이미지 비교"
      initial={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
      transition={{ duration: 0.22, ease }}
      className="on-dark fixed inset-0 z-30 flex flex-col bg-[var(--viewer)] text-white"
    >
      <header className="flex h-11 shrink-0 items-center gap-3 px-2">
        <button type="button" onClick={onClose} aria-label="목록으로" className="flex h-8 items-center gap-1 rounded-md px-2 text-white/85 hover:bg-white/10">
          <ChevronLeft size={18} />
          <span className="hidden sm:inline">목록</span>
        </button>
        <div className="mx-auto flex items-center gap-4" role="radiogroup" aria-label="비교 방식">
          {modes.map(({ mode: option, label }) => {
            const on = mode === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => changeMode(option)}
                className={`relative h-8 px-0.5 ${on ? "font-[650] text-white" : "text-white/60 hover:text-white"}`}
              >
                {label}
                {on && (
                  <motion.span layoutId="compare-mode" className="absolute right-0 bottom-0.5 left-0 h-0.5 rounded-full bg-white" transition={{ duration: 0.2, ease }} />
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setSwapped((value) => !value)}
          title="좌우 바꾸기 (X)"
          className="flex h-8 items-center gap-1.5 rounded-md px-2 text-white/85 hover:bg-white/10"
        >
          <SwapIcon size={17} />
          <span className="hidden sm:inline">좌우 바꾸기</span>
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 gap-0.5">
        {items.map((item) => (
          <PhotoPane
            key={item.src}
            item={item}
            frameItem={mode === "slider" ? a : item}
            first={item.id === a.id}
            mode={mode}
            split={split}
            view={view}
            onView={setView}
          />
        ))}
        {mode === "slider" && (
          <SliderControls a={a} view={view} onView={setView} split={split} onSplit={setSplit} />
        )}
      </div>

      <footer className="grid h-11 shrink-0 grid-cols-2 items-center gap-4 px-3 text-[13px] text-white/70">
        <FileLine label="A" item={a} />
        <FileLine label="B" item={b} alignEnd />
      </footer>
    </motion.div>
  );
}

function FileLine({ label, item, alignEnd = false }: { label: string; item: MediaItem; alignEnd?: boolean }) {
  return (
    <p className={`flex min-w-0 items-center gap-2 ${alignEnd ? "justify-end" : ""}`}>
      <span className="font-[650] text-white">{label}</span>
      <span className="truncate text-white/90" title={item.path}>
        {item.name}
      </span>
      <span className="shrink-0 tabular-nums">
        {item.width} x {item.height}px, {formatBytes(item.bytes)}
      </span>
    </p>
  );
}

function useBox(ref: RefObject<HTMLElement | null>, mode?: Mode) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setBox({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, mode]);
  return box;
}

// 해상도가 다른 두 이미지가 같은 크기로 겹치도록, 비교에서는 작은 이미지도 무대에 맞춰 키운다.
function fitScale(item: MediaItem, box: { width: number; height: number }) {
  if (box.width <= 0 || box.height <= 0) return 0;
  return Math.min((box.width - stagePadding) / item.width, (box.height - stagePadding) / item.height);
}

// 보이는 크기가 무대보다 클 때만 그 남는 만큼 옮길 수 있다.
function clampOffset(view: View, shown: { width: number; height: number }, box: { width: number; height: number }) {
  const limitX = Math.max(0, (shown.width - box.width) / 2);
  const limitY = Math.max(0, (shown.height - box.height) / 2);
  return { x: Math.max(-limitX, Math.min(limitX, view.x)), y: Math.max(-limitY, Math.min(limitY, view.y)) };
}

// 휠은 커서 자리를 기준으로 배율을 바꾸고, 끌면 옮기며, 두 번 누르면 화면에 맞춘다.
function useZoomPan(
  stage: RefObject<HTMLDivElement | null>, item: MediaItem, box: { width: number; height: number },
  view: View, onView: Dispatch<SetStateAction<View>>, clamped: { x: number; y: number },
) {
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useImageGestures(stage, (factor, clientX, clientY) => {
    const rect = stage.current!.getBoundingClientRect();
    const cx = clientX - rect.left - rect.width / 2;
    const cy = clientY - rect.top - rect.height / 2;
    onView((current) => {
      const zoom = Math.max(1, Math.min(maxZoom, current.zoom * factor));
      if (zoom === current.zoom) return current;
      if (zoom === 1) return fitView;
      const scale = fitScale(item, box) * current.zoom;
      const offset = clampOffset(current, { width: item.width * scale, height: item.height * scale }, box);
      const ratio = zoom / current.zoom;
      return { zoom, x: cx - (cx - offset.x) * ratio, y: cy - (cy - offset.y) * ratio };
    });
  });
  const startPan = (event: ReactPointerEvent<HTMLElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: clamped.x, oy: clamped.y };
    setDragging(true);
  };
  const movePan = (event: ReactPointerEvent<HTMLElement>) => {
    const start = drag.current;
    if (start) onView({ zoom: view.zoom, x: start.ox + event.clientX - start.x, y: start.oy + event.clientY - start.y });
  };
  const endPan = () => {
    drag.current = null;
    setDragging(false);
  };
  return { startPan, movePan, endPan, dragging, reset: () => onView(fitView) };
}

interface PaneProps {
  item: MediaItem;
  frameItem: MediaItem;
  first: boolean;
  mode: Mode;
  split: number;
  view: View;
  onView: Dispatch<SetStateAction<View>>;
}

function PhotoPane({ item, frameItem, first, mode, split, view, onView }: PaneProps) {
  const stage = useRef<HTMLDivElement>(null);
  const box = useBox(stage, mode);
  const scale = fitScale(frameItem, box) * view.zoom;
  const shown = { width: frameItem.width * scale, height: frameItem.height * scale };
  const offset = clampOffset(view, shown, box);
  const pan = useZoomPan(stage, item, box, view, onView, offset);
  const movable = view.zoom > 1;
  const overlay = mode === "slider";
  const position = overlay ? "absolute inset-0" : "relative min-w-0 flex-1 bg-black/40";

  return (
    <div
      ref={stage}
      className={`${position} overflow-hidden ${movable ? (pan.dragging ? "cursor-grabbing" : "cursor-grab") : ""}`}
      style={{
        order: first ? 0 : 1,
        zIndex: overlay && !first ? 1 : undefined,
        clipPath: overlay && !first ? `inset(0 0 0 ${split * 100}%)` : undefined,
      }}
      onDoubleClick={pan.reset}
      onPointerDown={(event) => movable && pan.startPan(event)}
      onPointerMove={pan.movePan}
      onPointerUp={pan.endPan}
      onPointerCancel={pan.endPan}
    >
      <Picture item={item} shown={shown} offset={offset} contain={overlay && !first} />
      {!overlay && <Badge label={first ? "A" : "B"} className="left-3" />}
    </div>
  );
}

function SliderControls(props: { a: MediaItem; view: View; onView: Dispatch<SetStateAction<View>>; split: number; onSplit: (split: number) => void }) {
  const { a, view, onView, split, onSplit } = props;
  const stage = useRef<HTMLDivElement>(null);
  const box = useBox(stage);
  // 두 이미지를 A의 비율로 맞춘 같은 상자에 그린다. B의 비율이 다르면 그 상자 안에 비율대로 들어간다.
  const scale = fitScale(a, box) * view.zoom;
  const shown = { width: a.width * scale, height: a.height * scale };
  const offset = clampOffset(view, shown, box);
  const pan = useZoomPan(stage, a, box, view, onView, offset);
  const moving = useRef(false);

  const splitAt = (clientX: number) => {
    const rect = stage.current?.getBoundingClientRect();
    if (rect) onSplit(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)));
  };

  // 화면에 맞춘 상태에서는 어디를 끌어도 막대를 옮긴다. 확대했으면 손잡이로 막대를, 나머지 자리로 사진을 옮긴다.
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const onHandle = (event.target as HTMLElement).closest("[data-split-handle]");
    if (view.zoom > 1 && !onHandle) return pan.startPan(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    moving.current = true;
    splitAt(event.clientX);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (moving.current) splitAt(event.clientX);
    else pan.movePan(event);
  };
  const onPointerUp = () => {
    moving.current = false;
    pan.endPan();
  };

  return (
    <div
      ref={stage}
      className={`absolute inset-0 z-10 touch-none overflow-hidden select-none ${view.zoom > 1 ? (pan.dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-ew-resize"}`}
      onDoubleClick={pan.reset}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white/90 shadow-[0_0_4px_rgb(0_0_0/0.5)]" style={{ left: `${split * 100}%` }} />
      <div
        data-split-handle
        role="slider"
        tabIndex={0}
        aria-label="비교 막대"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split * 100)}
        className="absolute top-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full bg-white text-black shadow-[var(--shadow)]"
        style={{ left: `${split * 100}%` }}
      >
        <SwapIcon size={16} />
      </div>
      <Badge label="A" className="left-3" />
      <Badge label="B" className="right-3" />
    </div>
  );
}

// 무대 가운데에 놓고 민 거리만큼 옮긴다. contain이면 받은 상자 안에 이미지 비율대로 넣는다.
function Picture({ item, shown, offset, contain = false }: { item: MediaItem; shown: { width: number; height: number }; offset: { x: number; y: number }; contain?: boolean }) {
  return (
    <img
      src={item.src}
      alt={item.name}
      draggable={false}
      className={`absolute top-1/2 left-1/2 max-w-none select-none ${contain ? "object-contain" : ""}`}
      style={{ width: shown.width, height: shown.height, transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))` }}
    />
  );
}

function Badge({ label, className }: { label: ReactNode; className: string }) {
  return <span className={`pointer-events-none absolute top-3 rounded bg-black/55 px-2 py-0.5 text-[13px] font-[650] text-white ${className}`}>{label}</span>;
}

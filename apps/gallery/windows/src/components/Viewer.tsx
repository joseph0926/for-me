// 크게 보기(r2): 위쪽 파일 이름과 동작, 이미지 확대와 끌어 옮기기, 아래 필름 띠와 크기, 배율 막대.
// 앞뒤 이동은 필름 띠와 방향키, 닫기는 "목록"과 Esc가 맡는다. 같은 일을 하던 사진 양옆 화살표, X, 형식 칩은 2026-11-26 사용자 결정으로 뺐다.
import { getCurrentWindow } from "@tauri-apps/api/window";
import { mediaFullscreen } from "../../../shared/fullscreen";
import "../../../shared/fullscreen.css";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";

import { formatBytes } from "../format";
import { thumbSrc, type MediaItem } from "../library";
import { canEditInScreenNote } from "../api";
import { ChevronLeft, ContractIcon, ExpandIcon, FilmIcon, PencilIcon, FitIcon, HeartIcon, InfoIcon, TrashIcon, ZoomInIcon, ZoomOutIcon } from "./Icons";
import { VideoPlayer } from "./VideoPlayer";

interface ViewerProps {
  items: MediaItem[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  onFavorite: (id: string) => void;
  // 보관함 밖에서 연 파일에는 갤러리 휴지통이 없어 넘기지 않는다.
  onTrash?: (id: string) => void;
  // 넘기면 Screen Note가 여는 형식에 편집 단추를 둔다.
  onEdit?: (id: string) => void;
  infoOpen: boolean;
  onToggleInfo: () => void;
}

// 배율은 원본 픽셀 기준이다. "fit"은 화면에 다 들어가는 배율이며 원본보다 키우지는 않는다.
type Zoom = "fit" | number;
const zoomSteps = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
const maxZoom = 4;
const stagePadding = 32;
// 필름 띠는 지금 항목 앞뒤로 이만큼만 그린다. 보관함 전체를 그리면 수천 장의 이미지를 한꺼번에 만든다.
const stripReach = 60;
// 마우스를 이만큼 움직이지 않으면 위아래 막대와 필름 띠를 160ms에 흐리게 숨긴다(tastepin 사진 갤러리 크게 보기).
const idleMs = 2000;
const fadeChrome = "transition-opacity duration-[160ms] ease-out";

export function Viewer({ items, index, onIndex, onClose, onFavorite, onTrash, onEdit, infoOpen, onToggleInfo }: ViewerProps) {
  const item = items[index];
  const [fullscreen, setFullscreen] = useState(false);
  const [screenError, setScreenError] = useState("");
  const [screen] = useState(() => mediaFullscreen(getCurrentWindow(), "windows", (active) => {
    setFullscreen(active);
    setScreenError("");
  }, setScreenError));
  useEffect(() => {
    window.addEventListener("keydown", screen.onKey, true);
    return () => {
      window.removeEventListener("keydown", screen.onKey, true);
      void screen.exit();
    };
  }, [screen]);
  useEffect(() => {
    if (!screenError) return;
    const timer = window.setTimeout(() => setScreenError(""), 3000);
    return () => window.clearTimeout(timer);
  }, [screenError]);
  const [filmstrip, setFilmstrip] = useState(true);
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<number | undefined>(undefined);
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [box, setBox] = useState({ width: 0, height: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const hasPrev = index > 0;
  const hasNext = index < items.length - 1;

  const padding = fullscreen ? 0 : stagePadding;
  const fitScale = box.width > 0 ? Math.min(1, (box.width - padding) / item.width, (box.height - padding) / item.height) : 1;
  const scale = zoom === "fit" ? fitScale : zoom;
  const minZoom = Math.min(fitScale, 0.25);
  const setScale = (next: number) => {
    const bounded = Math.max(minZoom, Math.min(maxZoom, next));
    setZoom(Math.abs(bounded - fitScale) < 0.001 ? "fit" : bounded);
  };
  const stepZoom = (direction: 1 | -1) => {
    // 맞춤 배율 바로 옆 단계(예: 72%에서 75%)로 가면 눈에 띄지 않으므로 10% 넘게 달라지는 단계로 간다.
    const next =
      direction > 0
        ? zoomSteps.find((step) => step > scale * 1.1)
        : [...zoomSteps].reverse().find((step) => step < scale / 1.1);
    setScale(next ?? (direction > 0 ? maxZoom : minZoom));
  };
  const go = (next: number) => {
    wake();
    setZoom("fit");
    onIndex(next);
  };

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const wake = () => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), idleMs);
  };
  // 열자마자 숨김 시계를 걸고, 닫히면 시계를 정리한다.
  useEffect(() => {
    idleTimer.current = window.setTimeout(() => setIdle(true), idleMs);
    return () => window.clearTimeout(idleTimer.current);
  }, []);

  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [index, filmstrip, fullscreen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest("input, textarea, select")) return;
      const isImage = item.kind !== "video";
      wake();
      if (event.key === "Escape" && !event.repeat) onClose();
      else if (event.key === "ArrowLeft" && hasPrev) go(index - 1);
      else if (event.key === "ArrowRight" && hasNext) go(index + 1);
      else if (event.key === "f" || event.key === "F") onFavorite(item.id);
      else if (event.key === "Delete") onTrash?.(item.id);
      else if (!fullscreen && (event.key === "i" || event.key === "I")) onToggleInfo();
      else if (isImage && (event.key === "+" || event.key === "=")) stepZoom(1);
      else if (isImage && event.key === "-") stepZoom(-1);
      else if (isImage && event.key === "0") setZoom("fit");
      else if (isImage && event.key === "1") setScale(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const fullscreenButton = (
    <button
      type="button"
      {...screen.button(fullscreen)}
      className="grid size-8 place-items-center rounded-md text-white/90 hover:bg-white/15"
    >
      {fullscreen ? <ContractIcon /> : <ExpandIcon />}
    </button>
  );
  const percent = Math.round(scale * 100);
  const sliderFill = ((scale - 0.25) / (maxZoom - 0.25)) * 100;

  return (
    <motion.div
      role="dialog"
      data-media-fullscreen={fullscreen || undefined}
      aria-modal="true"
      aria-label={`${item.name} 크게 보기`}
      initial={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
      transition={{ duration: 0.22, ease: [0.215, 0.61, 0.355, 1] }}
      onPointerMove={wake}
      className={`on-dark flex size-full flex-col bg-[var(--viewer)] text-white ${idle ? "cursor-none" : ""}`}
    >
      <header className={`flex h-11 shrink-0 items-center gap-1 px-2 ${fadeChrome} ${idle ? "opacity-0" : ""}`}>
        <button type="button" onClick={onClose} aria-label="목록으로" className="flex h-8 items-center gap-1 rounded-md px-2 text-white/85 hover:bg-white/10">
          <ChevronLeft size={18} />
          <span className="hidden sm:inline">목록</span>
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-[13px] text-white/90">{item.name}</p>
        <button
          type="button"
          aria-label="즐겨찾기"
          aria-pressed={item.favorite}
          onClick={() => onFavorite(item.id)}
          className={`grid size-8 place-items-center rounded-md hover:bg-white/10 ${item.favorite ? "text-[#ff6b70]" : "text-white/85"}`}
        >
          <HeartIcon size={18} filled={item.favorite} />
        </button>
        {onEdit && canEditInScreenNote(item) && (
          <button
            type="button"
            aria-label="Screen Note로 편집"
            title="Screen Note로 편집"
            onClick={() => onEdit(item.id)}
            className="grid size-8 place-items-center rounded-md text-white/85 hover:bg-white/10"
          >
            <PencilIcon size={18} />
          </button>
        )}
        {onTrash && (
          <button type="button" aria-label="휴지통으로 이동" onClick={() => onTrash(item.id)} className="grid size-8 place-items-center rounded-md text-white/85 hover:bg-white/10">
            <TrashIcon size={18} />
          </button>
        )}
        <button
          type="button"
          aria-label="정보 패널"
          aria-pressed={infoOpen}
          onClick={onToggleInfo}
          className={`grid size-8 place-items-center rounded-md hover:bg-white/10 ${infoOpen ? "bg-white/15 text-white" : "text-white/85"}`}
        >
          <InfoIcon size={18} />
        </button>
      </header>

      <div ref={stage} data-media-stage="" className="relative min-h-0 flex-1">
        {item.kind === "video" ? (
          <VideoPlayer key={item.id} item={item} toggleFullscreen={screen.toggle} fullscreenButton={fullscreenButton} />
        ) : (
          <ImageStage key={item.id} item={item} scale={scale} box={box} onToggleZoom={() => (zoom === "fit" ? setScale(1) : setZoom("fit"))} onWheelZoom={stepZoom} />
        )}
        {fullscreen && item.kind !== "video" && (
          <div className={`absolute top-4 right-4 rounded-md bg-black/60 transition-opacity focus-within:opacity-100 ${idle ? "opacity-0" : ""}`}>
            {fullscreenButton}
          </div>
        )}
        {screenError && <p role="alert" className="absolute top-4 left-1/2 -translate-x-1/2 rounded-md bg-black/80 px-3 py-2 text-sm text-white">{screenError}</p>}
      </div>

      <AnimatePresence initial={false}>
        {filmstrip && !fullscreen && (
          <motion.div
            ref={strip}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 56, opacity: idle ? 0 : 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: idle ? 0.16 : 0.18, ease: "easeOut" }}
            className="flex shrink-0 items-center gap-1 overflow-x-auto px-2.5 thin-scroll"
            aria-label="필름 띠"
          >
            {items.slice(Math.max(0, index - stripReach), index + stripReach + 1).map((other, offset) => {
              const i = Math.max(0, index - stripReach) + offset;
              return (
              <button
                key={other.id}
                type="button"
                aria-label={other.name}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
                className={`relative size-11 shrink-0 overflow-hidden rounded-[3px] transition-opacity ${
                  i === index ? "opacity-100 ring-2 ring-white" : "opacity-55 hover:opacity-90"
                }`}
              >
                <img src={thumbSrc(other)} alt="" loading="lazy" className="size-full object-cover" />
              </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      <footer className={`flex h-11 shrink-0 items-center gap-1 px-2 text-[13px] text-white/70 ${fadeChrome} ${idle ? "opacity-0" : ""}`}>
        <button
          type="button"
          aria-label="필름 띠"
          aria-pressed={filmstrip}
          onClick={() => setFilmstrip((v) => !v)}
          className={`grid size-8 place-items-center rounded-md hover:bg-white/10 ${filmstrip ? "text-white" : ""}`}
        >
          <FilmIcon size={18} />
        </button>
        <span className="ml-1 hidden tabular-nums sm:inline">
          {item.width} x {item.height}px
        </span>
        <span className="ml-3 hidden tabular-nums sm:inline">{formatBytes(item.bytes)}</span>

        {item.kind !== "video" && (
          <div className="ml-auto flex items-center">
            <button
              type="button"
              aria-label="화면에 맞추기"
              aria-pressed={zoom === "fit"}
              onClick={() => setZoom("fit")}
              className={`grid size-8 place-items-center rounded-md hover:bg-white/10 ${zoom === "fit" ? "text-white" : ""}`}
            >
              <FitIcon size={18} />
            </button>
            <select
              aria-label="배율"
              value={zoom === "fit" ? "fit" : String(zoom)}
              onChange={(event) => (event.target.value === "fit" ? setZoom("fit") : setScale(Number(event.target.value)))}
              className="mx-1 h-7 rounded-md border border-white/15 bg-[#1d1e21] px-1.5 text-[13px] text-white tabular-nums"
            >
              <option value="fit">맞춤 {Math.round(fitScale * 100)}%</option>
              {zoom !== "fit" && !zoomSteps.includes(zoom) && <option value={String(zoom)}>{percent}%</option>}
              {zoomSteps.map((step) => (
                <option key={step} value={String(step)}>
                  {step * 100}%
                </option>
              ))}
            </select>
            <button type="button" aria-label="축소" onClick={() => stepZoom(-1)} className="grid size-8 place-items-center rounded-md hover:bg-white/10">
              <ZoomOutIcon size={17} />
            </button>
            <input
              type="range"
              aria-label="배율 막대"
              className="range hidden w-28 sm:block"
              min={0.25}
              max={maxZoom}
              step={0.05}
              value={scale}
              style={{ "--fill": `${sliderFill}%` } as CSSProperties}
              onChange={(event) => setScale(Number(event.target.value))}
            />
            <button type="button" aria-label="확대" onClick={() => stepZoom(1)} className="grid size-8 place-items-center rounded-md hover:bg-white/10">
              <ZoomInIcon size={17} />
            </button>
            {!fullscreen && fullscreenButton}
          </div>
        )}
      </footer>
    </motion.div>
  );
}

interface StageProps {
  item: MediaItem;
  scale: number;
  box: { width: number; height: number };
  onToggleZoom: () => void;
  onWheelZoom: (direction: 1 | -1) => void;
}

// 이미지와 GIF를 배율대로 그리고, 화면보다 크면 끌거나 휠로 옮긴다.
function ImageStage({ item, scale, box, onToggleZoom, onWheelZoom }: StageProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const shownWidth = item.width * scale;
  const shownHeight = item.height * scale;
  // 화면보다 작으면 옮길 필요가 없으므로 옮긴 거리를 남는 폭 안으로 묶는다.
  const limitX = Math.max(0, (shownWidth - box.width) / 2);
  const limitY = Math.max(0, (shownHeight - box.height) / 2);
  const clamp = (x: number, y: number) => ({ x: Math.max(-limitX, Math.min(limitX, x)), y: Math.max(-limitY, Math.min(limitY, y)) });
  const shown = clamp(offset.x, offset.y);
  const movable = limitX > 0 || limitY > 0;

  const onPointerDown = (event: ReactPointerEvent) => {
    if (!movable) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: shown.x, oy: shown.y };
    setDragging(true);
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    const start = drag.current;
    if (start) setOffset(clamp(start.ox + event.clientX - start.x, start.oy + event.clientY - start.y));
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  // 화면보다 크게 확대했으면 휠은 사진을 옮기고(Shift는 가로), Ctrl과 함께 굴리거나 화면에 다 들어올 때는 배율을 바꾼다.
  const onWheel = (event: ReactWheelEvent) => {
    if (event.ctrlKey || !movable) {
      onWheelZoom(event.deltaY < 0 ? 1 : -1);
      return;
    }
    const sideways = event.shiftKey ? event.deltaY : event.deltaX;
    const down = event.shiftKey ? 0 : event.deltaY;
    setOffset(clamp(shown.x - sideways, shown.y - down));
  };

  return (
    <div
      className={`relative size-full overflow-hidden ${movable ? (dragging ? "cursor-grabbing" : "cursor-grab") : ""}`}
      onWheel={onWheel}
      onDoubleClick={onToggleZoom}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <img
        src={item.src}
        alt={item.name}
        draggable={false}
        // 무대 가운데에 놓고 옮긴 거리만큼 민다. grid 가운데 정렬은 사진이 무대보다 커지면 줄이 늘어나 위에 붙어,
        // 옮길 수 있는 범위(가운데 기준 limitY)로는 사진 아래쪽 끝까지 갈 수 없었다.
        className="absolute top-1/2 left-1/2 max-w-none select-none"
        style={{ width: shownWidth, height: shownHeight, transform: `translate(calc(-50% + ${shown.x}px), calc(-50% + ${shown.y}px))` }}
      />
    </div>
  );
}

import { useEffect, useRef, useState, type PointerEvent } from "react";

import { player } from "../api";
import { clock } from "../format";

interface SeekBarProps {
  positionMs: number;
  durationMs: number;
  onDragging: (dragging: boolean) => void;
}

export function SeekBar({ positionMs, durationMs, onDragging }: SeekBarProps) {
  const track = useRef<HTMLDivElement>(null);
  const [dragMs, setDragMs] = useState<number | null>(null);
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const frame = useRef(0);
  const disabled = durationMs <= 0;

  const msAt = (clientX: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * durationMs;
  };
  const stop = () => {
    cancelAnimationFrame(frame.current);
    setDragMs(null);
    onDragging(false);
  };
  const cancel = () => {
    if (dragMs === null) return;
    stop();
    void player.cancelDrag();
  };
  const move = (event: PointerEvent) => {
    const target = msAt(event.clientX);
    setHoverMs(target);
    if (dragMs === null) return;
    setDragMs(target);
    // 화면이 한 번 그려질 때 마지막 위치 하나만 보낸다.
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => void player.drag(target));
  };

  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    if (dragMs === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      cancel();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  });

  const dragging = dragMs !== null;
  const shownMs = dragMs ?? positionMs;
  const share = (ms: number) => `${disabled ? 0 : Math.min(1, ms / durationMs) * 100}%`;
  const bubbleMs = dragMs ?? hoverMs;

  return (
    <div
      ref={track}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="재생 위치"
      aria-disabled={disabled}
      aria-valuemin={0}
      aria-valuemax={Math.round(durationMs / 1000)}
      aria-valuenow={Math.round(shownMs / 1000)}
      aria-valuetext={`${clock(shownMs)} / ${clock(durationMs)}`}
      className={`group relative h-6 touch-none rounded-[4px] ${disabled ? "" : "cursor-pointer"}`}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const target = msAt(event.clientX);
        setDragMs(target);
        onDragging(true);
        void player.drag(target);
      }}
      onPointerMove={move}
      onPointerLeave={() => setHoverMs(null)}
      onPointerUp={(event) => {
        if (dragMs === null) return;
        const target = msAt(event.clientX);
        stop();
        setHoverMs(target);
        void player.seek(target);
      }}
      onPointerCancel={cancel}
    >
      <span className={`absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full bg-white/30 transition-[height] duration-[120ms] ease-out ${dragging ? "h-1.5" : "h-[3px]"}`}>
        <span className="block h-full bg-ink" style={{ width: share(shownMs) }} />
      </span>
      {!disabled && (
        <span
          className={`absolute top-1/2 -translate-1/2 rounded-full bg-ink transition-[width,height] duration-[120ms] ease-out ${dragging ? "size-[18px]" : "size-3"}`}
          style={{ left: share(shownMs) }}
        />
      )}
      {!disabled && bubbleMs !== null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full mb-1 -translate-x-1/2 rounded-[4px] bg-ink px-1.5 text-[13px] leading-[22px] font-semibold text-(--on-ink) tabular-nums"
          style={{ left: `clamp(24px, ${share(bubbleMs)}, calc(100% - 24px))` }}
        >
          {clock(bubbleMs)}
        </span>
      )}
    </div>
  );
}

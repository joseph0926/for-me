// 0과 100을 넘겨 끌면 막대만 조금 늘어났다가 놓으면 돌아온다. 음량 값은 0과 100에서 멈춘다.
import { useRef, useState, type PointerEvent } from "react";

const maxStretchPx = 14;
// 넘긴 거리가 늘수록 덜 늘어난다.
const resist = (over: number) => Math.sign(over) * maxStretchPx * (1 - Math.exp(-Math.abs(over) / 60));

export function VolumeSlider({ volume, onChange }: { volume: number; onChange: (volume: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [stretch, setStretch] = useState(0);
  const follow = (event: PointerEvent) => {
    const element = track.current;
    if (!element) return;
    // 늘어난 모양이 아니라 원래 자리로 계산한다.
    const box = element.parentElement!.getBoundingClientRect();
    const x = event.clientX - box.left;
    onChange(Math.min(100, Math.max(0, Math.round((x / box.width) * 100))));
    setStretch(resist(x < 0 ? x : Math.max(0, x - box.width)));
  };
  const release = () => {
    setDragging(false);
    setStretch(0);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="음량"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={volume}
      className="relative h-9 w-20 cursor-pointer touch-none rounded-[4px]"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        follow(event);
      }}
      onPointerMove={(event) => dragging && follow(event)}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -5, ArrowRight: 5 }[event.key];
        if (!step) return;
        event.preventDefault();
        event.stopPropagation();
        onChange(Math.min(100, Math.max(0, volume + step)));
      }}
    >
      <div
        ref={track}
        className={`absolute top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-white/30 ${dragging ? "" : "transition-[left,right] duration-[220ms] ease-out"}`}
        style={{ left: Math.min(0, stretch), right: -Math.max(0, stretch) }}
      >
        <span className="block h-full bg-ink" style={{ width: `${volume}%` }} />
      </div>
    </div>
  );
}

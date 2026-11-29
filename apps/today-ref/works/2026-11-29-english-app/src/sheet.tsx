import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  usePresence,
  useTransform,
  type MotionValue,
} from "motion/react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// vaul처럼 움직이는 바텀시트(2026-11-29 사용자 요청 "바텀시트만 vaul 처럼 더 좋게").
// 시트는 화면 아래에 붙어 손잡이와 함께 올라오고, 그동안 뒤 화면은 조금 줄며 위 모서리가 둥글어져 뒤로 물러난다.
// 시트를 아래로 끌면 손가락을 따라오고, 높이의 25%를 넘기거나 빠르게 내리면 닫히며 아니면 제자리로 돌아간다.
// 끄는 동안 덮개 어둡기와 뒤 화면의 물러남이 시트 위치를 그대로 따른다.
// 위로는 거의 끌리지 않고 넘친 만큼은 튕김 없이 돌아온다.

// vaul이 쓰는 곡선과 길이. 튕김 없이 끝에서 길게 가라앉는다
const vaulTransition = { duration: 0.5, ease: [0.32, 0.72, 0, 1] } as const;
// 닫히는 기준: 시트 높이의 비율과 아래로 내리는 속도(px/s)
const closeDistanceRatio = 0.25;
const closeVelocity = 500;

interface SheetLayerValue {
  // 0은 시트가 없는 상태, 1은 시트가 다 올라온 상태
  progress: MotionValue<number>;
  target: HTMLElement | null;
}

const SheetLayerContext = createContext<SheetLayerValue | null>(null);

// 앱 화면 전체를 감싼다. 시트는 이 층의 맨 위에 그려지고, 아래 화면 내용만 물러난다.
export function SheetLayer({ children }: { children: ReactNode }) {
  const progress = useMotionValue(0);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const scale = useTransform(progress, [0, 1], [1, 0.93]);
  const y = useTransform(progress, [0, 1], [0, 12]);
  const radius = useTransform(progress, [0, 1], [0, 14]);
  const dim = useTransform(progress, [0, 1], [0, 0.4]);

  return (
    <SheetLayerContext.Provider value={{ progress, target }}>
      <div className="relative h-full overflow-hidden bg-black">
        <motion.div
          className="h-full origin-top overflow-hidden bg-[var(--surface)]"
          style={{ scale, y, borderRadius: radius }}
        >
          {children}
        </motion.div>
        {/* 덮개 어둡기는 시트 위치에서 계산하므로 시트가 없을 때는 투명하고 누름을 막지 않는다 */}
        <motion.div className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: dim }} aria-hidden="true" />
        <div ref={setTarget} className="pointer-events-none absolute inset-0 *:pointer-events-auto" />
      </div>
    </SheetLayerContext.Provider>
  );
}

export function BottomSheet({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  const layer = useContext(SheetLayerContext);
  if (!layer?.target) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <SheetPanel key="sheet" progress={layer.progress} onClose={onClose} label={label}>
          {children}
        </SheetPanel>
      )}
    </AnimatePresence>,
    layer.target,
  );
}

function SheetPanel({
  progress,
  onClose,
  label,
  children,
}: {
  progress: MotionValue<number>;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  const [isPresent, safeToRemove] = usePresence();
  const panelRef = useRef<HTMLElement>(null);
  // 시트가 다 올라온 자리에서 아래로 내려간 거리(px). 들고 나는 움직임과 끌기가 같은 값을 움직인다
  const offset = useMotionValue(10_000);
  const heightOf = () => panelRef.current?.offsetHeight ?? 1;

  useMotionValueEvent(offset, "change", (value) => {
    progress.set(1 - Math.min(Math.max(value / heightOf(), 0), 1));
  });

  // 처음 그려지기 전에 시트 높이만큼 내려 둔 자리에서 올라오기 시작한다
  useLayoutEffect(() => {
    offset.set(heightOf());
    const controls = animate(offset, 0, vaulTransition);
    return () => controls.stop();
  }, [offset]);

  // 닫힐 때는 지금 자리(끌던 중이면 그 자리)에서 아래로 내려간 뒤 사라진다
  useEffect(() => {
    if (isPresent) return;
    const controls = animate(offset, heightOf(), vaulTransition);
    controls.then(() => {
      progress.set(0);
      safeToRemove?.();
    });
    return () => controls.stop();
  }, [isPresent, offset, progress, safeToRemove]);

  // vaul처럼 Escape로도 닫는다
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <button type="button" aria-label="닫기" className="absolute inset-0 z-30 cursor-default" onClick={onClose} />
      <motion.section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="absolute inset-x-0 bottom-0 z-40 rounded-t-[14px] bg-[var(--card)] px-6 pt-3 pb-7 shadow-[0_-8px_30px_-12px_rgb(0_0_0/0.3)] touch-none"
        style={{ y: offset }}
        drag={isPresent ? "y" : false}
        dragConstraints={{ top: 0 }}
        dragElastic={{ top: 0.04, bottom: 0 }}
        dragTransition={{ bounceStiffness: 600, bounceDamping: 60 }}
        dragMomentum={false}
        onDragEnd={(_, info) => {
          if (info.offset.y > heightOf() * closeDistanceRatio || info.velocity.y > closeVelocity) onClose();
          else animate(offset, 0, vaulTransition);
        }}
      >
        <div className="mx-auto mb-6 h-1.5 w-12 rounded-full bg-[var(--line)]" aria-hidden="true" />
        {children}
      </motion.section>
    </>
  );
}

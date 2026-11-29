// 아래에서 올라오는 시트(r3). 바깥을 누르거나 Esc로 닫고, 손잡이와 제목 줄을 아래로 끌어도 닫는다.
import { motion, useDragControls, type PanInfo } from "motion/react";
import { useEffect, type ReactNode, type RefObject } from "react";

import { sheet } from "../motion";

// 이만큼 끌어 내리거나 빠르게 내리면 닫고, 덜 끌면 제자리로 돌아온다
const closeDistance = 80;
const closeVelocity = 500;

export function Sheet({
  label,
  head,
  onClose,
  layer,
  over,
  children,
}: {
  label: string;
  head: ReactNode;
  onClose: () => void;
  // 시트를 담는 층. 날아가는 사진처럼 시트 위에 얹는 것의 좌표 기준이다
  layer?: RefObject<HTMLDivElement | null>;
  // 시트 바깥 같은 층에 얹는 것(날아가는 사진). 시트 안에 두면 시트의 움직임과 잘림을 함께 받는다
  over?: ReactNode;
  children: ReactNode;
}) {
  const drag = useDragControls();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const onDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > closeDistance || info.velocity.y > closeVelocity) onClose();
  };

  return (
    <div ref={layer} className="absolute inset-0 z-40">
      <motion.button
        type="button"
        aria-label="닫기"
        tabIndex={-1}
        className="absolute inset-0 bg-black/[0.18]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={sheet}
        onClick={onClose}
      />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="absolute inset-x-0 bottom-0 flex max-h-[85%] flex-col overflow-hidden rounded-t-work bg-raised shadow-[var(--shadow)]"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={sheet}
        // 목록 스크롤과 입력을 막지 않도록 끌기는 손잡이와 머리 줄에서만 시작한다
        drag="y"
        dragListener={false}
        dragControls={drag}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 1 }}
        // 덜 끌고 놓았을 때 제자리로 돌아오는 움직임. 임계 감쇠보다 조금 크게 둬 위로 튀어 넘지 않는다
        dragTransition={{ bounceStiffness: 600, bounceDamping: 50 }}
        onDragEnd={onDragEnd}
      >
        <div className="shrink-0 cursor-grab touch-none active:cursor-grabbing" onPointerDown={(event) => drag.start(event)}>
          <span aria-hidden="true" className="mx-auto mt-2 block h-1 w-10 rounded-full bg-line" />
          {head}
        </div>
        {children}
      </motion.section>
      {over}
    </div>
  );
}

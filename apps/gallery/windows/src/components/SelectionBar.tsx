// 하나라도 고르면 격자 아래 가운데에서 12px 떠오르는 일괄 작업 막대(tastepin 사진 갤러리 여러 장 고르기: 개수와 옮기기, 즐겨찾기,
// 휴지통, 해제). 개수만 바뀌면 막대는 두고 숫자만 넘긴다.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { FolderChoice, MediaItem } from "../library";
import { MoveEntries } from "./ContextMenu";
import { CloseIcon, CompareIcon, FolderIcon, HeartIcon, TrashIcon } from "./Icons";

interface SelectionBarProps {
  targets: MediaItem[];
  folders: FolderChoice[];
  onMove: (dest: string) => void;
  onMoveElsewhere: () => void;
  // 두 장을 골랐고 둘 다 정지 화면일 때만 넘긴다.
  onCompare?: () => void;
  count: number;
  allFavorite: boolean;
  inTrash: boolean;
  onFavorite: () => void;
  onTrash: () => void;
  onRestore: () => void;
  onClear: () => void;
}

export function SelectionBar({ targets, folders, onMove, onMoveElsewhere, onCompare, count, allFavorite, inTrash, onFavorite, onTrash, onRestore, onClear }: SelectionBarProps) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.22, ease: [0.215, 0.61, 0.355, 1] }}
          className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-[20px] bg-[var(--raised)] py-1 pr-1.5 pl-4 shadow-[var(--shadow)]"
          role="toolbar"
          aria-label="고른 항목"
        >
          <span className="flex items-center overflow-hidden pr-2 font-[650] whitespace-nowrap">
            <span className="relative inline-grid h-5 overflow-hidden tabular-nums">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  key={count}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -10, opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                >
                  {count}
                </motion.span>
              </AnimatePresence>
            </span>
            개 선택
          </span>
          {inTrash ? (
            <BarButton onClick={onRestore} label="복원" />
          ) : (
            <>
              {onCompare && <BarButton onClick={onCompare} label="비교" icon={<CompareIcon size={16} />} />}
              <MoveButton folders={folders} targets={targets} onMove={onMove} onElsewhere={onMoveElsewhere} />
              <BarButton onClick={onFavorite} label={allFavorite ? "즐겨찾기 빼기" : "즐겨찾기"} icon={<HeartIcon size={16} filled={allFavorite} />} />
              <BarButton onClick={onTrash} label="휴지통" icon={<TrashIcon size={16} />} />
            </>
          )}
          <button type="button" aria-label="선택 해제" onClick={onClear} className="grid size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)]">
            <CloseIcon size={15} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function BarButton({ onClick, label, icon, expanded }: { onClick: () => void; label: string; icon?: ReactNode; expanded?: boolean }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.95 }}
      transition={{ duration: 0.12 }}
      onClick={onClick}
      aria-expanded={expanded}
      className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 whitespace-nowrap hover:bg-[var(--hover)] ${expanded ? "bg-[var(--hover)]" : ""}`}
    >
      {icon}
      {label}
    </motion.button>
  );
}

// 옮길 폴더는 막대 위로 펼치는 메뉴에서 고른다. 오른쪽 클릭 메뉴의 "폴더로 옮기기"와 같은 목록이다.
function MoveButton({ folders, targets, onMove, onElsewhere }: { folders: FolderChoice[]; targets: MediaItem[]; onMove: (dest: string) => void; onElsewhere: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    // 메뉴만 닫고 선택은 남긴다. 격자의 Esc(선택 해제)까지 가지 않게 먼저 받는다.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const close = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={root} className="relative">
      <BarButton onClick={() => setOpen((value) => !value)} label="옮기기" icon={<FolderIcon size={16} />} expanded={open} />
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="옮길 폴더"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.14, ease: [0.215, 0.61, 0.355, 1] }}
            className="absolute bottom-full left-0 mb-2 w-60 origin-bottom-left rounded-md border border-[var(--line)] bg-[var(--raised)] p-1 shadow-[var(--shadow)]"
          >
            <MoveEntries folders={folders} targets={targets} onMove={(dest) => close(() => onMove(dest))()} onElsewhere={close(onElsewhere)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

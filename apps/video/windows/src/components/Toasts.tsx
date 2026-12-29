// 오른쪽 아래 알림. 최신 것만 온전히 보이고 이전 것은 뒤로 8px씩 밀린다. 가리키는 동안은 사라지지 않는다.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import { IconButton } from "./Button";
import { CloseIcon } from "./Icons";

export interface Toast {
  id: number;
  message: string;
  undo?: () => void;
}

export const maxToasts = 3;
const visibleMs = 5000;
const ease = [0.25, 0.1, 0.25, 1] as const;

export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div className="pointer-events-none fixed right-6 bottom-6 z-[60] w-[380px] max-w-[calc(100vw-48px)]" aria-live="polite">
      <AnimatePresence>
        {toasts.map((toast, index) => (
          <ToastCard key={toast.id} toast={toast} depth={toasts.length - 1 - index} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function ToastCard({ toast, depth, onDismiss }: { toast: Toast; depth: number; onDismiss: (id: number) => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), visibleMs);
    return () => window.clearTimeout(timer);
  }, [held, toast.id, onDismiss]);
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: depth > 0 ? 0.9 : 1, y: -depth * 8, scale: 1 - depth * 0.06 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.3, ease }}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      style={{ zIndex: 10 - depth }}
      className="pointer-events-auto absolute right-0 bottom-0 left-0 flex origin-bottom items-center gap-1 rounded-md bg-raised py-2 pr-2 pl-4 text-[14px] shadow-(--shadow)"
    >
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{toast.message}</span>
      {toast.undo && (
        <button
          type="button"
          onClick={() => {
            toast.undo?.();
            onDismiss(toast.id);
          }}
          className="pressable h-9 shrink-0 rounded-md px-3 font-[650] hover:bg-hover"
        >
          되돌리기
        </button>
      )}
      <IconButton label="닫기" tipAbove tipAlign="right" className="text-muted" onClick={() => onDismiss(toast.id)}>
        <CloseIcon size={15} />
      </IconButton>
    </motion.div>
  );
}

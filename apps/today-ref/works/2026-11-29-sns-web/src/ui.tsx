import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import type { User } from "./data";
import { compactCount } from "./format";
import { easeOutCubic, press, roll } from "./motion";

export function Avatar({ user, size = 36 }: { user: User; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white select-none"
      style={{ width: size, height: size, background: user.color, fontSize: Math.round(size * 0.42) }}
    >
      {user.name.slice(-2, -1) || user.name[0]}
    </span>
  );
}

// 버튼은 두 벌이다. 주 버튼(먹색 면, 담았으면 연두 면)과 보조 버튼(1px 선).
const base =
  "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-work px-[18px] text-[14px] font-semibold whitespace-nowrap transition-[filter,opacity,background-color] duration-[120ms] hover:brightness-[0.88] disabled:pointer-events-none disabled:opacity-40";

export const buttonClass = {
  primary: `${base} bg-ink text-surface`,
  saved: `${base} bg-accent text-accent-ink`,
  secondary: `${base} border border-line bg-raised text-ink hover:brightness-100 hover:bg-sunken`,
  icon: "inline-grid size-9 shrink-0 place-items-center rounded-work text-ink transition-colors duration-[120ms] hover:bg-sunken",
  // 보조 버튼과 같은 선을 두른 정사각 아이콘 버튼(뒤로, 넘기기, 공유)
  square: "inline-grid size-11 shrink-0 place-items-center rounded-work border border-line bg-raised text-ink transition-colors duration-[120ms] hover:bg-sunken disabled:pointer-events-none disabled:opacity-40",
};

export function PressButton(props: React.ComponentProps<typeof motion.button>) {
  return <motion.button whileTap={press} transition={{ duration: 0.12 }} {...props} />;
}

// 수가 바뀌면 늘면 아래에서, 줄면 위에서 새 수가 들어오며 겹쳐 바뀐다
export function RollingCount({ value, format = compactCount }: { value: number; format?: (value: number) => string }) {
  // 방향은 직전 값과 비교해야 해서 렌더 중에 이전 값을 갱신한다(React의 '이전 props 기억' 방식)
  const [previous, setPrevious] = useState(value);
  const [direction, setDirection] = useState(1);
  if (value !== previous) {
    setDirection(value > previous ? 1 : -1);
    setPrevious(value);
  }
  return (
    <span className="num relative inline-flex overflow-hidden align-bottom">
      <AnimatePresence initial={false} mode="popLayout" custom={direction}>
        <motion.span
          key={value}
          custom={direction}
          variants={{
            from: (d: number) => ({ y: d * 10, opacity: 0 }),
            to: { y: 0, opacity: 1 },
            gone: (d: number) => ({ y: d * -10, opacity: 0 }),
          }}
          initial="from"
          animate="to"
          exit="gone"
          transition={roll}
        >
          {format(value)}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

// 고른 칸 아래 2px 밑줄이 미끄러지는 두 칸 전환(프로필의 사진과 모음). 트랙 면은 두지 않는다
export function Segmented<T extends string>({
  id,
  value,
  options,
  onChange,
}: {
  id: string;
  value: T;
  options: { value: T; label: string; count: number }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="tablist" className="inline-flex gap-5">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={`relative h-11 text-[16px] ${selected ? "font-[650] text-ink" : "font-medium text-muted hover:text-ink"}`}
          >
            {option.label} <span className="num ml-0.5 text-faint">{option.count}</span>
            {selected && (
              <motion.span layoutId={`${id}-seg`} transition={{ duration: 0.2, ease: easeOutCubic }} className="absolute inset-x-0 bottom-0 h-0.5 bg-ink" />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

const ToastContext = createContext<(text: string, action?: Toast["action"]) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

const toastEase = [0.25, 0.1, 0.25, 1] as const;
const toastLife = 3600;

// 넓은 화면은 오른쪽 아래 24px, 휴대폰은 탭 막대 위 가운데. 최신 알림만 온전히 보이고 이전 알림은 뒤로 8px씩 밀려 0.94배씩 작아진다(3개까지)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (text: string, action?: Toast["action"]) => {
      const id = Date.now() + Math.random();
      setToasts((list) => [...list, { id, text, action }].slice(-3));
      timers.current.set(id, window.setTimeout(() => dismiss(id), toastLife));
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* 알림은 absolute라 이 상자의 폭을 만들지 못한다. 넓은 화면에서 폭을 주지 않으면 max-w-full이 0이 되어 글자가 한 자씩 세로로 쌓인다 */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-50 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[min(420px,calc(100vw-48px))]"
      >
        <AnimatePresence>
          {toasts.map((toast, index) => {
            const depth = toasts.length - 1 - index;
            return (
              <motion.div
                key={toast.id}
                initial={{ y: 16, opacity: 0 }}
                animate={{ y: -depth * 8, scale: 1 - depth * 0.06, opacity: 1 }}
                exit={{ y: 16, opacity: 0 }}
                transition={{ duration: 0.3, ease: toastEase }}
                style={{ zIndex: index, transformOrigin: "bottom center" }}
                className="pointer-events-auto absolute right-0 bottom-0 left-0 mx-auto flex min-h-12 w-max max-w-full items-center gap-4 rounded-work bg-ink py-2 pr-2 pl-4 text-[14px] text-surface shadow-[var(--shadow)] sm:left-auto"
              >
                <span className={depth > 0 ? "opacity-0" : undefined}>{toast.text}</span>
                {toast.action && (
                  <button
                    tabIndex={depth > 0 ? -1 : undefined}
                    onClick={() => {
                      toast.action?.run();
                      dismiss(toast.id);
                    }}
                    className={`h-9 rounded-work bg-accent px-3 font-semibold text-accent-ink ${depth > 0 ? "opacity-0" : ""}`}
                  >
                    {toast.action.label}
                  </button>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

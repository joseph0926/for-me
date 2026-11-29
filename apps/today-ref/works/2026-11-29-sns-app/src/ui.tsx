import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { User } from "./data";
import { compactCount } from "./format";
import { easeOutCubic, press, roll } from "./motion";
import { rememberScroll, savedScroll } from "./router";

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

// 버튼은 두 벌이다. 주 버튼(먹색 면, 담았으면 연두 면)과 보조 버튼(1px 선). 아이콘 버튼은 같은 모양의 정사각이다.
const base =
  "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-work px-[18px] text-[15px] font-semibold whitespace-nowrap transition-[filter,opacity,background-color] duration-[120ms] active:brightness-[0.88] disabled:pointer-events-none disabled:opacity-40";

export const buttonClass = {
  primary: `${base} bg-ink text-surface`,
  saved: `${base} bg-accent text-accent-ink`,
  secondary: `${base} border border-line bg-raised text-ink`,
  // 선 없는 아이콘 버튼(머리 줄, 반응 줄)
  icon: "inline-grid size-11 shrink-0 place-items-center rounded-work text-ink transition-colors duration-[120ms] active:bg-sunken",
  // 보조 버튼과 같은 선을 두른 정사각 아이콘 버튼(공유)
  square: "inline-grid size-11 shrink-0 place-items-center rounded-work border border-line bg-raised text-ink transition-colors duration-[120ms] active:bg-sunken",
  // 사진 위에 얹는 아이콘 버튼(뒤로). 사진이 밝아도 보이도록 어두운 면을 깐다
  onPhoto: "inline-grid size-11 shrink-0 place-items-center rounded-work bg-[var(--scrim)] text-white",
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

// 고른 칸 아래 2px 밑줄이 미끄러지는 칸 전환(홈의 추천과 팔로잉, 프로필의 사진과 모음)
export function Segmented<T extends string>({
  id,
  value,
  options,
  onChange,
  size = "md",
}: {
  id: string;
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
  size?: "md" | "lg";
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
            className={`relative h-11 ${size === "lg" ? "text-[17px]" : "text-[16px]"} ${selected ? "font-[650] text-ink" : "font-medium text-muted"}`}
          >
            {option.label}
            {option.count !== undefined && <span className="num ml-1 text-faint">{option.count}</span>}
            {selected && (
              <motion.span layoutId={`${id}-seg`} transition={{ duration: 0.2, ease: easeOutCubic }} className="absolute inset-x-0 bottom-1 h-0.5 bg-ink" />
            )}
          </button>
        );
      })}
    </div>
  );
}

// 화면 하나의 세로 스크롤 영역. 떠날 때의 위치를 주소별로 기억했다가 돌아오면 그 위치로 연다.
// layoutScroll은 격자 칸에서 상세 사진으로 이어지는 공유 요소가 스크롤된 거리를 함께 재게 한다.
export function Screen({ hash, children, className = "" }: { hash: string; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = savedScroll(hash);
  }, [hash]);
  return (
    <motion.div
      ref={box}
      layoutScroll
      onScroll={(event) => rememberScroll(hash, event.currentTarget.scrollTop)}
      className={`scroll-area absolute inset-0 ${className}`}
    >
      {children}
    </motion.div>
  );
}

// 화면 위에 붙는 머리 줄. 맨 위에서는 경계가 없고, 화면을 내리면 아래에 옅은 선 그림자가 120ms에 생긴다(tastepin 헤더)
export function StickyHead({ children, className = "" }: { children: ReactNode; className?: string }) {
  const head = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const area = head.current?.closest(".scroll-area");
    if (!area) return;
    const onScroll = () => setScrolled(area.scrollTop > 4);
    onScroll();
    area.addEventListener("scroll", onScroll, { passive: true });
    return () => area.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <div ref={head} className={`sticky top-0 z-20 bg-surface transition-shadow duration-[120ms] ${scrolled ? "shadow-[0_1px_0_var(--line)]" : ""} ${className}`}>
      {children}
    </div>
  );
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

// 아래 탭 막대(또는 답글 칸) 위 가운데. 최신 알림만 온전히 보이고 이전 알림은 뒤로 8px씩 밀려 0.94배씩 작아진다(3개까지)
export function ToastProvider({ bottom, children }: { bottom: number; children: ReactNode }) {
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
      <div aria-live="polite" className="pointer-events-none absolute inset-x-3 z-[60] transition-[bottom] duration-200" style={{ bottom }}>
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
                className="pointer-events-auto absolute inset-x-0 bottom-0 mx-auto flex min-h-12 w-max max-w-full items-center gap-4 rounded-work bg-ink py-2 pr-2 pl-4 text-[14px] text-surface shadow-[var(--shadow)]"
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

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-20 text-center">
      <p className="text-[17px] font-[650]">{title}</p>
      {children}
    </div>
  );
}

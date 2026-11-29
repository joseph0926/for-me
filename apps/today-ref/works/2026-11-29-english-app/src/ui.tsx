import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import { band, sheet } from "./motion";
import { canSpeak, speak } from "./speech";

type IconName = "close" | "speaker" | "check" | "back" | "today" | "chart";

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    close: <path d="M6 6l12 12M18 6L6 18" />,
    speaker: (
      <>
        <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
        <path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />
      </>
    ),
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    back: <path d="M15 5l-7 7 7 7" />,
    today: (
      <>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M4 10h16M9 3v4M15 3v4" />
      </>
    ),
    chart: <path d="M5 19V11M12 19V5M19 19v-6" />,
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

type ButtonTone = "primary" | "secondary";

export function Button({
  tone = "primary",
  children,
  onClick,
  disabled,
  className = "",
}: {
  tone?: ButtonTone;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const toneClass =
    tone === "primary"
      ? "bg-accent text-[var(--on-accent)] active:bg-[var(--accent-press)]"
      : "border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] active:bg-[var(--backdrop)]";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`h-12 w-full rounded-work text-[16px] font-bold transition-[background-color,scale] duration-[120ms] ease-out active:scale-95 disabled:opacity-40 ${toneClass} ${className}`}
    >
      {children}
    </button>
  );
}

export function SpeakButton({ text, label, size = "md" }: { text: string; label: string; size?: "md" | "lg" }) {
  const [speaking, setSpeaking] = useState(false);
  const available = canSpeak();

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function toggle() {
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speak(text, () => setSpeaking(false));
  }

  const sizeClass = size === "lg" ? "size-11" : "size-9";
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={!available}
      aria-label={speaking ? `${label} 멈추기` : label}
      aria-pressed={speaking}
      className={`grid shrink-0 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] disabled:opacity-40 aria-pressed:border-[var(--ink)] aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--surface)] ${sizeClass}`}
    >
      <Icon name="speaker" className={size === "lg" ? "size-6" : "size-5"} />
    </button>
  );
}

// 문제 화면 맨 위: 닫기, 진행 막대, 진행 수
export function SessionTop({ done, total, onClose }: { done: number; total: number; onClose: () => void }) {
  const ratio = total === 0 ? 0 : done / total;
  return (
    <div className="flex items-center gap-3 px-4 pt-3 pb-2">
      <button
        type="button"
        onClick={onClose}
        aria-label="닫기"
        className="-ml-2 grid size-10 place-items-center text-[var(--muted)]"
      >
        <Icon name="close" className="size-6" />
      </button>
      <div
        className="h-3 flex-1 overflow-hidden rounded-full bg-[var(--backdrop)]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-label="진행"
      >
        <motion.div
          className="h-full rounded-full bg-accent"
          initial={false}
          animate={{ width: `${ratio * 100}%` }}
          transition={band}
        />
      </div>
      <span className="w-10 text-right text-[14px] font-medium text-[var(--muted)] tabular-nums">
        {done}/{total}
      </span>
    </div>
  );
}

export type ResultKind = "right" | "wrong";

// 답을 낸 뒤 아래 전체 폭으로 올라오는 띠. 안에 결과와 계속하기 단추를 둔다.
export function ResultBand({
  kind,
  title,
  children,
  onContinue,
}: {
  kind: ResultKind | null;
  title: string;
  children?: ReactNode;
  onContinue: () => void;
}) {
  return (
    <AnimatePresence>
      {kind && (
        <motion.section
          key="band"
          role="status"
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={band}
          className={`absolute inset-x-0 bottom-0 z-20 px-4 pt-4 pb-5 ${
            kind === "right" ? "bg-[var(--right-soft)]" : "bg-[var(--wrong-soft)]"
          }`}
        >
          <h2
            className={`flex items-center gap-2 text-[19px] font-bold ${
              kind === "right" ? "text-[var(--right)]" : "text-[var(--wrong)]"
            }`}
          >
            {kind === "right" ? <Icon name="check" className="size-6" /> : <Icon name="close" className="size-6" />}
            {title}
          </h2>
          <div className="mt-2 mb-4 space-y-2 text-[15px] leading-relaxed text-[var(--ink)]">{children}</div>
          <Button onClick={onContinue}>계속하기</Button>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

export function NextReviewBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex h-7 items-center rounded-work border border-[var(--line)] bg-[var(--card)] px-2.5 text-[13px] font-medium text-[var(--ink)]">
      {label}
    </span>
  );
}

// 헷갈리기 쉬운 쓰임을 설명하는 노란 칸
export function NoteBox({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-work bg-[var(--note)] px-3 py-2.5 text-[14px] leading-relaxed text-[var(--ink)]">
      {children}
    </p>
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
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.button
            key="scrim"
            type="button"
            aria-label="닫기"
            className="absolute inset-0 z-30 bg-black/20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={sheet}
            onClick={onClose}
          />
          <motion.section
            key="sheet"
            role="dialog"
            aria-label={label}
            className="absolute inset-x-0 bottom-0 z-40 rounded-t-work bg-[var(--card)] px-5 pt-2 pb-6 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.25)]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={sheet}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--line)]" />
            {children}
          </motion.section>
        </>
      )}
    </AnimatePresence>
  );
}

// [[단어]]로 표시한 목표 단어만 형광 칠한 문장
export function MarkedSentence({ text }: { text: string }) {
  const parts = text.split(/(\[\[[^\]]+\]\])/);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith("[[") ? (
          <mark key={index} className="rounded-[2px] bg-[var(--mark)] px-0.5 font-bold text-[var(--ink)]">
            {part.slice(2, -2)}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

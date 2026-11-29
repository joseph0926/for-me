import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import { band, rise, sweep } from "./motion";
import { BottomSheet } from "./sheet";
import { canSpeak, speak } from "./speech";

type IconName = "close" | "speaker" | "check" | "back" | "arrow" | "today" | "chart";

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
    arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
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

// 버튼 값은 /tastepin 버튼 컴포넌트에서 고른 값이다(2026-11-29 사용자 요청 "버튼만 /tastepin 으로 수정").
// 누르는 동안 120ms에 0.95배로 줄고(움직임 줄이기에서는 생략), 마우스를 올리면 밝기를 0.88로 낮추며,
// 쓸 수 없으면 0.4로 흐리고, 키보드 초점은 1px 강조색 선과 그 밖의 3px 옅은 강조색 번짐이다.
const pressClass =
  "transition-[filter,background-color,color,scale] duration-[120ms] ease-out active:scale-95 motion-reduce:active:scale-100 disabled:opacity-40";
const focusClass =
  "focus-visible:outline-none focus-visible:shadow-[0_0_0_1px_var(--accent),0_0_0_4px_color-mix(in_srgb,var(--accent)_35%,transparent)]";

type ButtonTone = "primary" | "secondary";

// 주 버튼은 본문색(먹색)으로 채우고 글자는 표면색이다. 다크 모드에서는 밝은 면과 어두운 글자로 뒤집힌다.
// 보조 버튼은 투명한 바탕에 1px 테두리와 본문색 글자다. 높이 44px, 모서리 6px, 글자 14px 굵기 600.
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
      ? "bg-[var(--ink)] text-[var(--surface)] hover:brightness-[0.88]"
      : "border border-[var(--line)] bg-transparent text-[var(--ink)] hover:bg-[var(--backdrop)]";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`h-11 w-full rounded-[6px] px-[18px] text-[14px] font-semibold ${pressClass} ${focusClass} ${toneClass} ${className}`}
    >
      {children}
    </button>
  );
}

// 아이콘 버튼은 36px 정사각형에 바탕 없이 아이콘만 두고, 마우스를 올리면 옅은 면이 깔린다
export const iconButtonClass = `grid size-9 shrink-0 place-items-center rounded-[6px] hover:bg-[var(--backdrop)] ${pressClass} ${focusClass}`;

// 소리 단추는 아이콘 버튼이다. 읽는 중에는 먹색 면으로 뒤집어 멈출 수 있다는 것을 보인다
export function SpeakButton({ text, label }: { text: string; label: string }) {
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

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={!available}
      aria-label={speaking ? `${label} 멈추기` : label}
      aria-pressed={speaking}
      className={`${iconButtonClass} text-[var(--ink)] aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--surface)]`}
    >
      <Icon name="speaker" className="size-5" />
    </button>
  );
}

// 문제 화면 맨 위: 닫기, 진행 막대, 진행 수. label을 주면 진행 수 자리에 대신 보인다(같은 날 다시 묻기).
export function SessionTop({
  done,
  total,
  label,
  onClose,
}: {
  done: number;
  total: number;
  label?: string;
  onClose: () => void;
}) {
  const ratio = total === 0 ? 0 : Math.min(done / total, 1);
  return (
    <div className="flex items-center gap-3 px-4 pt-3 pb-2">
      <button
        type="button"
        onClick={onClose}
        aria-label="닫기"
        className={`-ml-1.5 text-[var(--muted)] ${iconButtonClass}`}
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
      <span className="min-w-10 text-right text-[14px] font-medium whitespace-nowrap text-[var(--muted)] tabular-nums">
        {label ?? `${done}/${total}`}
      </span>
    </div>
  );
}

export type ResultKind = "right" | "wrong";

// 답을 낸 뒤 아래 전체 폭으로 올라오는 띠. 안에 결과와 계속하기 단추를 둔다.
// r1처럼 선 없이 상태색을 옅게 칠한 면 하나로 맞음과 틀림을 나누고, 위 모서리는 각지게 화면 폭을 채운다.
// 위쪽 선은 사용자가 촌스럽다고 해 뺐다(2026-11-29). 주 버튼이 먹색이라 옅은 상태색 면과 겹쳐도 탁해지지 않는다.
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
          className={`absolute inset-x-0 bottom-0 z-20 px-5 pt-5 pb-5 ${
            kind === "right" ? "bg-[var(--right-soft)]" : "bg-[var(--wrong-soft)]"
          }`}
        >
          <h2
            className={`flex items-center gap-2 text-[19px] font-bold ${
              kind === "right" ? "text-[var(--right)]" : "text-[var(--wrong)]"
            }`}
          >
            {/* 채점 표시처럼 아이콘이 먼저 작게 찍히고 커진다(튕김 없이) */}
            <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...band, delay: 0.08 }}>
              {kind === "right" ? <Icon name="check" className="size-6" /> : <Icon name="close" className="size-6" />}
            </motion.span>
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
    <span className="inline-flex h-7 items-center rounded-full bg-[var(--backdrop)] px-3 text-[13px] font-bold text-[var(--ink)]">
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

export { BottomSheet } from "./sheet";

export type ChoiceState = "idle" | "answer" | "wrong";

// 단어 복습과 지문 문제가 함께 쓰는 선택지. 테두리 대신 옅게 채운 줄이고, 열릴 때 차례로 올라온다.
// 채점되면 정답 줄은 초록으로 칠하고 체크가 찍히며, 고른 오답 줄은 빨강으로 칠하고 짧게 좌우로 흔들린다.
export function ChoiceButton({
  index,
  state,
  disabled,
  onClick,
  children,
}: {
  index: number;
  state: ChoiceState;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const stateClass =
    state === "answer"
      ? "bg-[var(--right-soft)] text-[var(--right)]"
      : state === "wrong"
        ? "bg-[var(--wrong-soft)] text-[var(--wrong)]"
        : "bg-[var(--card)] text-[var(--ink)] active:bg-[var(--backdrop)]";
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-state={state}
      initial={{ y: 12, opacity: 0 }}
      animate={state === "wrong" ? { y: 0, opacity: 1, x: [0, -6, 5, -3, 0] } : { y: 0, opacity: 1, x: 0 }}
      transition={state === "wrong" ? { duration: 0.28, ease: "easeOut" } : { ...rise, delay: index * 0.04 }}
      className={`flex w-full items-center justify-between gap-3 rounded-[12px] px-4 py-4 text-left text-[16px] font-medium transition-colors duration-[180ms] ${stateClass}`}
    >
      <span>{children}</span>
      <AnimatePresence>
        {state !== "idle" && (
          <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={band}>
            <Icon name={state === "answer" ? "check" : "close"} className="size-5" />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

// 학습 도중 닫기를 누르면 무엇이 남고 사라지는지 알리고 한 번 더 묻는다
export function CloseConfirm({
  open,
  title,
  detail,
  onStay,
  onLeave,
}: {
  open: boolean;
  title: string;
  detail: string;
  onStay: () => void;
  onLeave: () => void;
}) {
  return (
    <BottomSheet open={open} onClose={onStay} label={title}>
      <h2 className="text-[20px] font-bold tracking-[-0.01em]">{title}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-[var(--muted)]">{detail}</p>
      <div className="mt-6 space-y-2">
        <Button onClick={onStay}>이어서 하기</Button>
        <Button tone="secondary" onClick={onLeave}>
          그만하기
        </Button>
      </div>
    </BottomSheet>
  );
}

// [[단어]]로 표시한 목표 단어만 형광 칠한 문장. 문장이 화면에 들어오면 칠이 왼쪽에서 오른쪽으로 그어진다
export function MarkedSentence({ text }: { text: string }) {
  const parts = text.split(/(\[\[[^\]]+\]\])/);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith("[[") ? (
          <mark key={index} className="relative isolate bg-transparent px-0.5 font-bold text-[var(--ink)]">
            <motion.span
              aria-hidden="true"
              className="absolute inset-x-0 top-[12%] bottom-[4%] -z-10 origin-left rounded-[3px] bg-[var(--mark)]"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ ...sweep, delay: 0.18 }}
            />
            {part.slice(2, -2)}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

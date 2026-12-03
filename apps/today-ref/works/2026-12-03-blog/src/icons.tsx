import type { Stage } from "./data";

type P = { className?: string };

export function Heart({ filled, className }: P & { filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      aria-hidden
      className={className}
    >
      <path
        d="M10 16.5s-6-3.7-6-8.1A3.4 3.4 0 0 1 10 6.6a3.4 3.4 0 0 1 6 1.8c0 4.4-6 8.1-6 8.1Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LinkIcon({ className }: P) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-.9.9" />
      <path d="M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l.9-.9" />
    </svg>
  );
}

export function Arrow({ className }: P) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

export function Chevron({ open, className }: P & { open?: boolean }) {
  return (
    <svg
      viewBox="0 0 12 12"
      width="12"
      height="12"
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      style={{
        transform: open ? "rotate(180deg)" : undefined,
        transition: "transform 200ms cubic-bezier(0.23,1,0.32,1)",
      }}
    >
      <path d="M3 4.5 6 7.5 9 4.5" />
    </svg>
  );
}

// 고친 정도 표시. 초교는 빈 원, 재교는 반 찬 원, 교료는 찬 원이다(r1의 자라는 정도 아이콘 자리).
export function StageMark({ stage, className }: P & { stage: Stage }) {
  return (
    <svg
      viewBox="0 0 14 14"
      width="14"
      height="14"
      aria-hidden
      className={className}
    >
      <circle
        cx="7"
        cy="7"
        r="5.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {stage === 2 && (
        <path d="M7 1.75a5.25 5.25 0 0 1 0 10.5Z" fill="currentColor" />
      )}
      {stage === 3 && <circle cx="7" cy="7" r="5.25" fill="currentColor" />}
    </svg>
  );
}

// 빈 글 목록 자리의 선 아이콘(32px, 빈 책꽂이)
export function Shelf({ className }: P) {
  return (
    <svg
      viewBox="0 0 32 32"
      width="32"
      height="32"
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 26h24" />
      <path d="M7 26V9h4v17M13 26V12h4v14" />
      <path d="m20 25.5 3-15 3.6.8-3 14.7" />
    </svg>
  );
}

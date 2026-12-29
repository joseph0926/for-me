// 버튼 모양은 역할별로 둘이다: 채운 주 버튼과 옅은 보조 버튼. 아이콘만 있는 버튼은 이름을 툴팁으로 보인다.
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";

import { TrashIcon } from "./Icons";

interface ButtonProps extends ComponentProps<"button"> {
  primary?: boolean;
  icon?: ReactNode;
}

export function Button({ primary = false, icon, children, className = "", ...rest }: ButtonProps) {
  const look = primary ? "bg-ink text-(--on-ink) hover:opacity-90" : "bg-raised text-ink hover:brightness-125";
  return (
    <button
      type="button"
      className={`pressable inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3.5 text-[14px] font-semibold whitespace-nowrap disabled:opacity-40 ${look} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

interface IconButtonProps extends ComponentProps<"button"> {
  label: string;
  // 툴팁이 버튼 위에 뜬다. 재생 화면 아래 줄처럼 아래 자리가 없는 곳에 쓴다.
  tipAbove?: boolean;
  tipAlign?: "center" | "right";
}

export function IconButton({ label, tipAbove = false, tipAlign = "center", className = "", children, ...rest }: IconButtonProps) {
  const expanded = rest["aria-expanded"] === true;
  return (
    <button
      type="button"
      aria-label={label}
      className={`group/tip pressable relative grid size-9 shrink-0 place-items-center rounded-md text-ink hover:bg-hover disabled:opacity-40 ${expanded ? "bg-hover" : ""} ${className}`}
      {...rest}
    >
      {children}
      {!expanded && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute z-30 hidden rounded-[4px] bg-raised px-2 py-1 text-[13px] leading-none font-normal whitespace-nowrap text-ink shadow-(--shadow) group-hover/tip:block group-focus-visible/tip:block group-disabled/tip:hidden ${tipAbove ? "bottom-full mb-2" : "top-full mt-1.5"} ${tipAlign === "right" ? "right-0" : "left-1/2 -translate-x-1/2"}`}
        >
          {label}
        </span>
      )}
    </button>
  );
}

const confirmMs = 3000;

// 같은 자리를 3초 안에 한 번 더 눌러야 실행한다. Esc나 다른 곳을 누르면 처음으로 돌아간다.
export function TrashButton({ onConfirm, disabled }: { onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), confirmMs);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    <Button
      disabled={disabled}
      icon={<TrashIcon size={17} />}
      onBlur={() => setArmed(false)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !armed) return;
        event.stopPropagation();
        setArmed(false);
      }}
      onClick={() => {
        setArmed(!armed);
        if (armed) onConfirm();
      }}
      className={armed ? "bg-(--danger)! text-white! hover:brightness-100!" : ""}
    >
      <span aria-live="polite">{armed ? "한 번 더 눌러 보내기" : "휴지통으로 보내기"}</span>
    </Button>
  );
}

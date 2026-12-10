// 메뉴 항목 목록. 가리킨 항목으로 옅은 면 하나가 따라 움직인다(tastepin 드롭다운 메뉴: 항목 30px, 글자 14px).
import { motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { CheckIcon } from "./Icons";

export interface MenuEntry {
  key: string;
  label: ReactNode;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  hint?: string;
  onSelect: () => void;
}

export function MenuList({ entries, role = "menuitem" }: { entries: MenuEntry[]; role?: "menuitem" | "menuitemradio" | "menuitemcheckbox" }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const activeIndex = entries.findIndex((entry) => entry.key === hovered && !entry.disabled);
  return (
    <div
      className="relative isolate flex flex-col [--row-height:30px]"
      onPointerLeave={() => setHovered(null)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHovered(null);
      }}
    >
      {activeIndex >= 0 && (
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{ y: `${activeIndex * 100}%` }}
          transition={{ duration: 0.12, ease: [0.215, 0.61, 0.355, 1] }}
          className="pointer-events-none absolute inset-x-0 top-0 h-[var(--row-height)] rounded-[4px] bg-[var(--hover)]"
        />
      )}
      {entries.map((entry) => (
        <button
          key={entry.key}
          type="button"
          role={role}
          aria-checked={role === "menuitem" ? undefined : Boolean(entry.checked)}
          disabled={entry.disabled}
          onPointerEnter={() => setHovered(entry.key)}
          onFocus={() => setHovered(entry.key)}
          onClick={entry.onSelect}
          className={`relative z-[1] flex h-[var(--row-height)] w-full items-center gap-2 rounded-[4px] px-2.5 text-left text-[14px] disabled:text-[var(--faint)] ${
            entry.danger ? "text-[#d8383e] dark:text-[#ff6b70]" : ""
          }`}
        >
          <span className="relative flex min-w-0 flex-1 items-center gap-2">{entry.label}</span>
          {entry.hint && <span className="relative text-[13px] text-[var(--faint)]">{entry.hint}</span>}
          {entry.checked && <CheckIcon size={15} className="relative" />}
        </button>
      ))}
    </div>
  );
}

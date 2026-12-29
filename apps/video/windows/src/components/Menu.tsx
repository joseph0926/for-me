// 메뉴와 떠 있는 창. 열면 첫 항목으로 초점이 가고, 닫으면 열기 전 자리로 돌아온다.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

import { CheckIcon } from "./Icons";

export const easeOut = [0.215, 0.61, 0.355, 1] as const;

export interface MenuItem {
  label: string;
  checked?: boolean;
  danger?: boolean;
  // 누른 뒤에도 메뉴를 열어 둔다. 한 번 더 눌러 확인하는 항목에 쓴다.
  keepOpen?: boolean;
  onSelect: () => void;
}

const popMotion = {
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96 },
  transition: { duration: 0.14, ease: easeOut },
};

function useDismiss(active: boolean, contains: (target: Node) => boolean, close: () => void) {
  const latest = useRef({ contains, close });
  useEffect(() => {
    latest.current = { contains, close };
  });
  useEffect(() => {
    if (!active) return;
    const onPointer = (event: PointerEvent) => {
      if (!latest.current.contains(event.target as Node)) latest.current.close();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // 재생 화면의 Esc(닫기)까지 가지 않게 여기서 멈춘다.
      event.stopPropagation();
      event.preventDefault();
      latest.current.close();
    };
    const onLeave = () => latest.current.close();
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onLeave);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onLeave);
    };
  }, [active]);
}

function MenuList({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const buttons = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
  const radio = items.some((item) => item.checked !== undefined);

  useEffect(() => {
    const all = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    (all.find((button) => button.getAttribute("aria-checked") === "true") ?? all[0])?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    const count = items.length;
    const moves: Record<string, number> = { ArrowDown: (active + 1) % count, ArrowUp: (active - 1 + count) % count, Home: 0, End: count - 1 };
    let target = moves[event.key];
    if (target === undefined && event.key.length === 1 && event.key !== " ") {
      target = items.findIndex((_, step) => items[(active + 1 + step) % count].label.startsWith(event.key));
      if (target >= 0) target = (active + 1 + target) % count;
    }
    if (event.key === "Tab") onClose();
    // 재생 화면의 단축키로 새지 않게 메뉴 안의 키는 여기서 끝낸다.
    event.stopPropagation();
    if (target === undefined || target < 0) return;
    event.preventDefault();
    buttons()[target]?.focus();
  };

  return (
    <div ref={list} role="menu" onKeyDown={onKeyDown} className="relative isolate flex flex-col">
      <span
        aria-hidden="true"
        style={{ transform: `translateY(${active * 30}px)` }}
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[30px] rounded-[4px] bg-hover transition-transform duration-[120ms] ease-out"
      />
      {items.map((item, index) => (
        <button
          key={index}
          type="button"
          role={radio ? "menuitemradio" : "menuitem"}
          aria-checked={radio ? Boolean(item.checked) : undefined}
          onPointerMove={(event) => event.currentTarget.focus()}
          onFocus={() => setActive(index)}
          onClick={() => {
            if (!item.keepOpen) onClose();
            item.onSelect();
          }}
          className={`flex h-[30px] items-center gap-3 rounded-[4px] px-2.5 text-left text-[14px] whitespace-nowrap outline-none! ${item.danger ? "text-error" : ""}`}
        >
          <span className="flex-1">{item.label}</span>
          {item.checked && <CheckIcon size={15} />}
        </button>
      ))}
    </div>
  );
}

const panelLook = "rounded-md bg-raised p-1 text-ink shadow-(--shadow)";

interface PopoverProps {
  trigger: (props: { onClick: (event: MouseEvent) => void; "aria-expanded": boolean; "aria-haspopup": "menu" | "dialog" }) => ReactNode;
  above?: boolean;
  align?: "left" | "right";
  // items를 주면 메뉴, 아니면 children을 담은 창이다.
  items?: MenuItem[];
  children?: ReactNode;
  label?: string;
  // 재생 화면용. 마우스로 열었으면 닫은 뒤 단추에 초점을 남기지 않아 Space가 재생과 멈춤으로 간다.
  releaseFocus?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Popover({ trigger, above = false, align = "right", items, children, label, releaseFocus = false, onOpenChange }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const openedByMouse = useRef(false);
  const change = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
    if (next) return;
    if (releaseFocus && openedByMouse.current) (document.activeElement as HTMLElement | null)?.blur();
    else root.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  };
  useDismiss(open, (target) => Boolean(root.current?.contains(target)), () => change(false));
  return (
    <div ref={root} className="relative">
      {trigger({
        onClick: (event) => {
          // 키보드로 누른 click은 detail이 0이다.
          openedByMouse.current = event.detail > 0;
          change(!open);
        },
        "aria-expanded": open, "aria-haspopup": items ? "menu" : "dialog" })}
      <AnimatePresence>
        {open && (
          <motion.div
            {...popMotion}
            role={items ? undefined : "dialog"}
            aria-label={label}
            className={`absolute z-40 min-w-40 ${panelLook} ${above ? "bottom-full mb-2" : "top-full mt-1.5"} ${align === "right" ? "right-0" : "left-0"}`}
            style={{ transformOrigin: `${align} ${above ? "bottom" : "top"}` }}
          >
            {items ? <MenuList items={items} onClose={() => change(false)} /> : children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export interface MenuAt {
  x: number;
  y: number;
  items: MenuItem[];
}

export function ContextMenu({ menu, onClose }: { menu: MenuAt; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: menu.x, top: menu.y });
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  const close = () => {
    onClose();
    before?.focus({ preventScroll: true });
  };
  // 창 끝에 닿으면 커서 반대쪽으로 연다.
  useLayoutEffect(() => {
    const width = root.current?.offsetWidth ?? 0;
    const height = root.current?.offsetHeight ?? 0;
    setPlace({
      left: menu.x + width > window.innerWidth - 8 ? Math.max(8, menu.x - width) : menu.x,
      top: menu.y + height > window.innerHeight - 8 ? Math.max(8, menu.y - height) : menu.y,
    });
  }, [menu.x, menu.y]);
  useDismiss(true, (target) => Boolean(root.current?.contains(target)), close);
  return (
    <motion.div ref={root} {...popMotion} style={{ ...place, transformOrigin: "top left" }} className={`fixed z-50 min-w-44 ${panelLook}`}>
      <MenuList items={menu.items} onClose={close} />
    </motion.div>
  );
}

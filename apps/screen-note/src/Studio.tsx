import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { version } from "../src-tauri/tauri.conf.json";
import { Icon } from "./Icon";
import logo from "./assets/screen-note-logo.png";
import { toolNames } from "./document";
import type { Tool } from "./document";

export function StudioHeader({ name, onOpen, children }: {
  name?: string;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <header className="studio-header">
      <div className="brand">
        <img src={logo} width="34" height="34" alt="" />
        <span>Screen Note<small>버전 {version}</small></span>
      </div>
      {name && <span className="document-name" title={name}>{name}</span>}
      <div className="header-actions">
        <button onClick={onOpen} aria-label={name ? "다른 이미지 열기" : "파일 열기"}><Icon name="open" />열기</button>
        {children}
      </div>
    </header>
  );
}

const toolOrder: Tool[] = ["select", "crop", "pen", "memo", "cover", "highlight"];
const shortcuts: Record<Tool, string> = { select: "V", crop: "C", pen: "P", memo: "T", cover: "R", highlight: "H" };

const isMac = /Mac/i.test(navigator.platform);
export const undoShortcut = {
  label: isMac ? "⌘Z" : "Ctrl+Z",
  aria: isMac ? "Meta+Z" : "Control+Z",
};

export function useEditorShortcuts(disabled: boolean, onSelect: (tool: Tool) => void, onUndo?: () => void) {
  useEffect(() => {
    if (disabled) return;
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 ||
          event.altKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector(".replacement")) return;

      if (event.metaKey || event.ctrlKey) {
        const primaryOnly = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
        if (primaryOnly && event.key.toLowerCase() === "z" && onUndo) {
          event.preventDefault();
          onUndo();
        }
        return;
      }
      const tool = toolOrder.find(tool => shortcuts[tool] === event.key.toUpperCase());
      if (tool) {
        event.preventDefault();
        onSelect(tool);
      }
    }
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [disabled, onSelect, onUndo]);
}

export function ToolRail({ active, disabled, onSelect }: {
  active: Tool;
  disabled?: boolean;
  onSelect?: (tool: Tool) => void;
}) {
  const [hint, setHint] = useState<Tool | null>(null);
  const current = useRef<HTMLButtonElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const button = current.current;
    const marker = highlight.current;
    const rail = marker?.parentElement;
    if (!button || !marker || !rail) return;
    // 좁은 창에서는 도구가 아래 한 줄로 바뀌므로 실제 버튼을 기준으로 삼는다.
    const align = () => {
      marker.style.width = button.offsetWidth + "px";
      marker.style.height = button.offsetHeight + "px";
      marker.style.transform = `translate(${button.offsetLeft}px, ${button.offsetTop}px)`;
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(button);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [active]);
  const timer = useRef<number | undefined>(undefined);
  const warm = useRef(false);
  function dismiss() {
    window.clearTimeout(timer.current);
    warm.current = false;
    setHint(null);
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div className="tool-rail" role="group" aria-label="편집 도구" onPointerLeave={dismiss}>
      <span ref={highlight} className="tool-highlight" aria-hidden="true" />
      {toolOrder.map(tool => (
        <button key={tool} ref={active === tool ? current : null} type="button" disabled={disabled} aria-pressed={active === tool}
          aria-label={toolNames[tool]} aria-keyshortcuts={shortcuts[tool]}
          onPointerEnter={event => {
            if (disabled || event.pointerType !== "mouse") return;
            window.clearTimeout(timer.current);
            if (warm.current) setHint(tool);
            else timer.current = window.setTimeout(() => { warm.current = true; setHint(tool); }, 400);
          }}
          onPointerLeave={() => { window.clearTimeout(timer.current); setHint(null); }}
          onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setHint(tool); }}
          onBlur={dismiss} onKeyDown={event => { if (event.key === "Escape") dismiss(); }}
          onClick={() => onSelect?.(tool)}>
          <Icon name={tool} /><span className="tool-name">{toolNames[tool]}</span>
          {hint === tool && !disabled && <span className="tool-tip" role="tooltip">
            {toolNames[tool]} <kbd>{shortcuts[tool]}</kbd>
          </span>}
        </button>
      ))}
    </div>
  );
}

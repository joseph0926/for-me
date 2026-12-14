interface ViewerWindow {
  isFullscreen(): Promise<boolean>;
  setSimpleFullscreen(enabled: boolean): Promise<void>;
}

// 앱 창이 이미 전체 화면이었다면 사진과 동영상을 닫아도 창 상태는 그대로 둔다.
export function mediaFullscreen(
  window: ViewerWindow,
  platform: "mac" | "windows",
  display: (active: boolean) => void,
  report: (message: string) => void,
) {
  let active = false;
  let requested = false;
  let changing = false;
  let expandedWindow = false;

  async function change(next: boolean) {
    requested = next;
    if (changing) return;
    changing = true;
    try {
      // 창의 응답을 기다리는 중에 Esc를 누르거나 크게 보기를 닫을 수 있다.
      while (requested !== active) {
        if (requested) {
          const alreadyFull = await window.isFullscreen();
          if (!requested) break;
          if (!alreadyFull) await window.setSimpleFullscreen(true);
          expandedWindow = !alreadyFull;
          active = true;
        } else {
          if (expandedWindow) await window.setSimpleFullscreen(false);
          expandedWindow = false;
          active = false;
        }
        display(active);
      }
    } catch {
      requested = active;
      report(active ? "전체 화면을 종료할 수 없습니다" : "전체 화면을 열 수 없습니다");
    } finally {
      changing = false;
    }
  }

  const toggle = () => change(!requested);
  const exit = () => change(false);
  const mac = platform === "mac";
  function button(fullscreen: boolean) {
    const label = fullscreen ? "전체 화면 종료" : "전체 화면";
    return {
      "aria-label": label,
      "aria-keyshortcuts": mac ? "Meta+Enter F11" : "Control+Enter F11",
      title: `${label} (${mac ? "⌘+Enter" : "Ctrl+Enter"} 또는 F11)`,
      onClick: toggle,
    };
  }
  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing) return;
    const escape = event.key === "Escape" && (active || requested);
    const shortcut = !event.shiftKey && !event.altKey && (
      (event.key === "F11" && !event.metaKey && !event.ctrlKey) ||
      (event.key === "Enter" && event.metaKey === mac && event.ctrlKey !== mac)
    );
    if (!escape && !shortcut) return;
    if (event.target && event.target instanceof HTMLElement &&
      (event.target.isContentEditable || event.target.closest("textarea, select, input:not([type=range])"))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (escape) void exit();
    else void toggle();
  }
  return { toggle, exit, onKey, button };
}

import { useSyncExternalStore } from "react";

// 창 너비 같은 미디어 조건을 구독한다. 조건이 바뀔 때만 다시 그린다.
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

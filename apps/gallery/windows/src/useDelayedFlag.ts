import { useEffect, useState } from "react";

// 작업이 delayMs보다 오래 걸릴 때만 표시를 켜고, 켠 뒤에는 minMs 동안 유지해 깜빡이지 않게 한다(tastepin 로딩 표시).
export function useDelayedFlag(active: boolean, delayMs = 300, minMs = 400): boolean {
  const [shownAt, setShownAt] = useState<number | null>(null);

  useEffect(() => {
    if (active && shownAt === null) {
      const timer = window.setTimeout(() => setShownAt(Date.now()), delayMs);
      return () => window.clearTimeout(timer);
    }
    if (!active && shownAt !== null) {
      const remaining = Math.max(0, minMs - (Date.now() - shownAt));
      const timer = window.setTimeout(() => setShownAt(null), remaining);
      return () => window.clearTimeout(timer);
    }
  }, [active, shownAt, delayMs, minMs]);

  return shownAt !== null;
}

import { useFrameReady } from "lastframe/react";
import { useEffect, useState } from "react";

export function useGalleryFrameReady(gridMounted: boolean) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!gridMounted || ready) return;
    let active = true;
    const frame = requestAnimationFrame(() => {
      const visible = [...document.querySelectorAll<HTMLImageElement>("#root [data-item] img")].filter((image) => {
        const rect = image.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0
          && rect.top < window.innerHeight && rect.left < window.innerWidth;
      });
      // 읽지 못한 사진은 격자 자체의 오류 표시로 넘긴다. 빈 보관함도 바로 준비된다.
      void Promise.allSettled(visible.map((image) => image.decode())).then(() => {
        if (active) setReady(true);
      });
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [gridMounted, ready]);
  useFrameReady(ready);
}

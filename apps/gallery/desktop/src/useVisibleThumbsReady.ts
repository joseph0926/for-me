import { useEffect, useState } from "react";

const isInViewport = (element: Element) => {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
};

export function useVisibleThumbsReady(loaded: boolean): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!loaded || ready) return;
    let active = true;
    // 목록이 반영된 렌더가 배치된 다음 프레임에 화면 안의 이미지를 모은다. 동영상 썸네일은 기다리지 않는다.
    let frame: number;
    const deadline = performance.now() + 1500;
    const check = () => {
      // 저장한 사본을 읽는 동안에는 사진 칸에 아직 이미지가 없다.
      if (performance.now() < deadline && [...document.querySelectorAll<HTMLElement>("[data-photo-thumb]:empty")].some(isInViewport)) {
        frame = requestAnimationFrame(check);
        return;
      }
      const visible = [...document.querySelectorAll<HTMLImageElement>("#root img")].filter(isInViewport);
      // 읽지 못한 사진이 있어도 나머지 사진의 색 추출은 시작한다.
      void Promise.all(visible.map((image) => image.decode().catch(() => undefined))).then(() => {
        if (active) setReady(true);
      });
    };
    frame = requestAnimationFrame(check);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [loaded, ready]);

  return ready;
}

// 보관함을 다 읽은 뒤 화면 안의 썸네일이 다 그려졌는지 알린다. lastframe은 이 값이 true가 되면 저장 화면을 걷는다.
// 목록만 반영된 때 걷으면 사진이 보이던 저장 화면에서 빈 칸 격자로 잠깐 되돌아가므로, 보이는 썸네일의 해독까지 기다린다.
// 끝내 오지 않아도 lastframe의 제한 시간(10초)이 저장 화면을 걷는다.
import { useEffect, useState } from "react";

const isInViewport = (element: Element) => {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
};

// 측정용 빌드에서만 목록이 반영된 시각을 저장 화면의 색 점 색으로 알린다(main.tsx의 색 점).
// lastframe 0.1.0의 오버레이 id와 열린 shadow root에 기대므로 측정 밖에서는 쓰지 않는다.
function markStage(stage: string) {
  if (import.meta.env.VITE_LASTFRAME_MARK !== "1") return;
  document.getElementById("lastframe-overlay")?.shadowRoot?.querySelector("[data-lastframe-frame]")?.setAttribute("data-stage", stage);
}

export function useVisibleThumbsReady(loaded: boolean): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!loaded || ready) return;
    markStage("loaded");
    let active = true;
    // 목록이 반영된 렌더가 배치된 다음 프레임에 화면 안의 이미지를 모은다. 동영상 썸네일은 기다리지 않는다.
    const frame = requestAnimationFrame(() => {
      const visible = [...document.querySelectorAll<HTMLImageElement>("#root img")].filter(isInViewport);
      // 읽지 못한 이미지도 기다림을 끝낸다. 깨진 썸네일 때문에 저장 화면이 제한 시간까지 남지 않게 한다.
      void Promise.all(visible.map((image) => image.decode().catch(() => undefined))).then(() => {
        if (active) setReady(true);
      });
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [loaded, ready]);

  return ready;
}

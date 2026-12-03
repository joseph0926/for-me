// 격자, 정보 패널, 필름 띠의 썸네일. 동영상은 따로 만든 정지 화면 없이 0.1초 지점 장면을 보인다.
// 원본 파일을 그대로 읽으므로 원본에는 아무것도 쓰지 않는다. 사진이 많을 때의 메모리와 속도는 아직 재지 않았다.
import type { MediaItem } from "../library";

// 측정용 빌드(VITE_THUMB_CROSSORIGIN=1)에서만 썸네일을 CORS로 받는다. 페이지(tauri://localhost)와 출처가 다른
// asset:// 이미지는 이 속성이 없으면 캔버스로 픽셀을 읽을 수 없어, lastframe이 저장 화면에 작은 사본을 남기지 못한다.
// 2026-12-03 실험이며 결과는 ../../docs/mac-verification.md에 있다.
const crossOrigin = import.meta.env.VITE_THUMB_CROSSORIGIN === "1" ? "anonymous" : undefined;

export function Thumb({ item, className, eager = false }: { item: MediaItem; className?: string; eager?: boolean }) {
  if (item.kind === "video") {
    return <video src={`${item.src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} className={className} />;
  }
  return (
    <img
      src={item.src}
      alt=""
      crossOrigin={crossOrigin}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      className={className}
    />
  );
}

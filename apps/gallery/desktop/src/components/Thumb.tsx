// 격자, 정보 패널, 필름 띠의 썸네일. 동영상은 따로 만든 정지 화면 없이 0.1초 지점 장면을 보인다.
// 원본 파일을 그대로 읽으므로 원본에는 아무것도 쓰지 않는다. 사진이 많을 때의 메모리와 속도는 아직 재지 않았다.
import type { MediaItem } from "../library";

export function Thumb({ item, className, eager = false }: { item: MediaItem; className?: string; eager?: boolean }) {
  if (item.kind === "video") {
    return <video src={`${item.src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} className={className} />;
  }
  return <img src={item.src} alt="" loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className={className} />;
}

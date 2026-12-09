import type { useImageViewport } from "./useImageViewport";

export function ZoomControls({ viewport, disabled }: { viewport: ReturnType<typeof useImageViewport>; disabled?: boolean }) {
  return (
    <div className="zoom-controls" role="group" aria-label="이미지 배율"
      title="두 손가락으로 벌리거나 Ctrl과 휠로 확대합니다. 스크롤로 이동합니다.">
      <button disabled={disabled || viewport.zoom <= 1} aria-label="축소" onClick={() => viewport.changeZoom(1 / 1.25)}>−</button>
      <span className="fit-scale">{Math.round(viewport.scale * 100)}%</span>
      <button disabled={disabled || viewport.zoom >= viewport.maxZoom} aria-label="확대" onClick={() => viewport.changeZoom(1.25)}>+</button>
      <button disabled={disabled || viewport.zoom === 1} onClick={viewport.reset}>창에 맞춤</button>
    </div>
  );
}

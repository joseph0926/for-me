import { useEffectEvent, useLayoutEffect, type RefObject } from "react";

const scrollGain = 0.5;
// 픽셀 단위로 400만큼 움직이면 배율이 두 배가 된다.
const pixelsToDouble = 400;

export function attachGentleScroll(element: HTMLElement, axis: "x" | "y") {
  let remainder = 0;
  const onWheel = (event: WheelEvent) => {
    if (!event.cancelable || event.ctrlKey || event.metaKey || event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return;
    const delta = axis === "y" ? event.deltaY : event.deltaX || (event.shiftKey ? event.deltaY : 0);
    if (!delta) return;
    event.preventDefault();
    const position = axis === "y" ? "scrollTop" : "scrollLeft";
    const limit = axis === "y" ? element.scrollHeight - element.clientHeight : element.scrollWidth - element.clientWidth;
    const target = Math.max(0, Math.min(limit, element[position] + remainder + delta * scrollGain));
    element[position] = target;
    // WebKit이 스크롤 위치를 반올림해도 여러 번의 작은 입력을 잃지 않는다.
    remainder = target - element[position];
  };
  element.addEventListener("wheel", onWheel, { passive: false });
  return () => element.removeEventListener("wheel", onWheel);
}

export function useImageGestures(
  stage: RefObject<HTMLElement | null>,
  onZoom: (factor: number, clientX: number, clientY: number) => void,
  onPan?: (dx: number, dy: number) => void,
) {
  const zoom = useEffectEvent(onZoom);
  const pan = useEffectEvent((dx: number, dy: number) => {
    onPan?.(dx, dy);
    return Boolean(onPan);
  });
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    let pinchScale: number | null = null;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (pinchScale !== null) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? element.clientHeight : 1;
      const dy = event.deltaY * unit;
      const dx = event.deltaX * unit;
      if (!event.ctrlKey && pan((dx || (event.shiftKey ? dy : 0)) * scrollGain, (event.shiftKey ? 0 : dy) * scrollGain)) return;
      if (dy) zoom(2 ** (-Math.max(-pixelsToDouble, Math.min(pixelsToDouble, dy)) / pixelsToDouble), event.clientX, event.clientY);
    };
    // Mac의 WebKit은 핀치 시작 때부터의 누적 배율을 보낸다.
    const gesture = (event: Event) => {
      event.preventDefault();
      const { scale, clientX, clientY } = event as MouseEvent & { scale: number };
      if (event.type === "gesturestart") {
        pinchScale = 1;
      } else if (pinchScale !== null && Number.isFinite(scale) && scale > 0 && scale !== pinchScale) {
        zoom(Math.sqrt(scale / pinchScale), clientX, clientY);
        pinchScale = scale;
      }
      if (event.type === "gestureend") pinchScale = null;
    };
    element.addEventListener("wheel", wheel, { passive: false });
    const gestures = ["gesturestart", "gesturechange", "gestureend"];
    for (const type of gestures) element.addEventListener(type, gesture, { passive: false });
    return () => {
      element.removeEventListener("wheel", wheel);
      for (const type of gestures) element.removeEventListener(type, gesture);
    };
  }, [stage]);
}

import type { CSSProperties } from "react";
import type { Mark, Region } from "./document";
import { resistance } from "./limits";
import type { EdgeStop } from "./limits";
import { outlineBounds } from "./resize";

// 표시가 이미지 끝에 막힌 쪽에 막대를 두고, 더 밀수록 저항하며 두꺼워진다.
// 표시의 위치와 크기는 끝에서 멈춘 값 그대로이고 막대만 손을 따라간다.
// visible은 지금 화면에 그리는 이미지 영역이다. 확대해 끝이 화면 밖이면 막대도 밖에 놓여 잘린다.
export function EdgeBands({ stops, visible, scale, released }: {
  stops: EdgeStop[]; visible: Region; scale: number; released: boolean;
}) {
  return stops.map(({ side, at, over, from, to }) => {
    const push = over * scale;
    if (push < 2) return null;
    const thickness = 2 + resistance(push, 6);
    let style: CSSProperties;
    if (side === "left" || side === "right") {
      const wall = (at - visible.x) * scale;
      style = { left: side === "left" ? wall : wall - thickness, top: (from - visible.y) * scale,
        width: thickness, height: (to - from) * scale };
    } else {
      const wall = (at - visible.y) * scale;
      style = { top: side === "top" ? wall : wall - thickness, left: (from - visible.x) * scale,
        width: (to - from) * scale, height: thickness };
    }
    return <span key={side} className="edge-band" data-side={side} data-released={released || undefined}
      aria-hidden="true" style={style} />;
  });
}

// 되돌린 표시가 어디에 있는지 잠깐 테두리로 보인다. 선택은 바꾸지 않는다.
export function UndoFlash({ mark, visible, scale }: { mark: Mark; visible: Region; scale: number }) {
  const bounds = outlineBounds(mark, scale);
  return <span className="undo-flash" aria-hidden="true" style={{
    left: (bounds.x - visible.x) * scale, top: (bounds.y - visible.y) * scale,
    width: bounds.width * scale, height: bounds.height * scale,
  }} />;
}

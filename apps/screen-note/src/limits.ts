import type { Mark, Point, Region } from "./document.ts";
import { memoRatio, outwardDrag } from "./resize.ts";
import type { Corner } from "./resize.ts";

export type Side = "left" | "right" | "top" | "bottom";
/**
 * 이미지 끝에 막혀 끈 만큼 가지 못한 쪽. 값은 모두 이미지 픽셀이다.
 * at은 막은 끝의 좌표, over는 그 끝을 넘어 요청한 거리, from과 to는 그 끝을 따라 표시가 걸친 범위다.
 */
export type EdgeStop = { side: Side; at: number; over: number; from: number; to: number };

export const allSides: readonly Side[] = ["left", "right", "top", "bottom"];

// 끝 너머로 민 거리가 커질수록 덜 늘어나 limit에 가까워진다.
export function resistance(distance: number, limit: number) {
  return limit * Math.tanh(distance / (limit * 2));
}

export function moveRequest(area: Region, start: Point, end: Point): Region {
  return { ...area, x: area.x + end.x - start.x, y: area.y + end.y - start.y };
}

/**
 * 이미지 끝이 없었다면 크기 조절이 만들었을 영역과, 그 끌기로 움직이는 두 변.
 * 메모는 resizeMark처럼 글자 비율을 유지하므로 한쪽 끝에 막혀도 두 변이 함께 멈춘다.
 */
export function resizeRequest(mark: Mark, corner: Corner, start: Point, end: Point) {
  const area = mark.area;
  let { dx, dy } = outwardDrag(corner, start, end);
  if (mark.tool === "memo") {
    const ratio = memoRatio(area, dx, dy);
    dx = area.width * (ratio - 1);
    dy = area.height * (ratio - 1);
  }
  const requested: Region = {
    x: corner.right ? area.x : area.x - dx,
    y: corner.bottom ? area.y : area.y - dy,
    width: area.width + dx,
    height: area.height + dy,
  };
  const sides: Side[] = [corner.right ? "right" : "left", corner.bottom ? "bottom" : "top"];
  return { requested, sides };
}

// 적용된 영역이 이미지 끝에 닿아 있고 요청한 변이 그 끝을 넘은 쪽만 막힌 것으로 본다.
// 최소 크기나 글자 크기 상한에서 멈춘 것은 이미지 끝이 아니므로 고르지 않는다.
export function edgeStops(requested: Region, applied: Region, view: Region, sides: readonly Side[]): EdgeStop[] {
  const stops: EdgeStop[] = [];
  for (const side of sides) {
    const horizontal = side === "left" || side === "right";
    const far = side === "right" || side === "bottom";
    const axis = horizontal ? "x" : "y";
    const size = horizontal ? "width" : "height";
    const edge = (area: Region) => far ? area[axis] + area[size] : area[axis];
    const wall = edge(view);
    const over = far ? edge(requested) - wall : wall - edge(requested);
    const touching = far ? edge(applied) >= wall - 0.5 : edge(applied) <= wall + 0.5;
    if (over <= 0 || !touching) continue;
    const across = horizontal ? "y" : "x";
    const length = horizontal ? "height" : "width";
    stops.push({
      side, at: wall, over,
      from: Math.max(applied[across], view[across]),
      to: Math.min(applied[across] + applied[length], view[across] + view[length]),
    });
  }
  return stops;
}

import test from "node:test";
import assert from "node:assert/strict";
import { moveMark } from "../src/document.ts";
import { handles, resizeMark } from "../src/resize.ts";
import { allSides, edgeStops, moveRequest, resizeRequest, resistance } from "../src/limits.ts";

const view = { x: 100, y: 200, width: 400, height: 300 };
const box = { tool: "cover", area: { x: 180, y: 280, width: 100, height: 50 }, color: "#111111", strokeWidth: 4 };

test("이미지 오른쪽 끝 너머로 옮기면 막힌 쪽과 넘긴 거리, 표시가 걸친 범위를 알린다", () => {
  const start = { x: 200, y: 300 };
  const end = { x: 500, y: 300 };
  const moved = moveMark(box, start, end, view);
  assert.equal(moved.area.x, 400);
  assert.deepEqual(edgeStops(moveRequest(box.area, start, end), moved.area, view, allSides),
    [{ side: "right", at: 500, over: 80, from: 280, to: 330 }]);
});

test("이미지 안에서 옮기거나 끝에 딱 닿기만 하면 막힌 쪽이 없다", () => {
  const start = { x: 200, y: 300 };
  for (const end of [{ x: 250, y: 320 }, { x: 420, y: 300 }]) {
    const moved = moveMark(box, start, end, view);
    assert.deepEqual(edgeStops(moveRequest(box.area, start, end), moved.area, view, allSides), []);
  }
});

test("모서리를 이미지 끝 너머로 끌면 그 모서리가 움직이는 두 변 중 막힌 변만 고른다", () => {
  const se = handles(box, 1, view).find(handle => handle.corner.id === "se");
  const end = { x: se.x + 400, y: se.y + 30 };
  const resized = resizeMark(box, se.corner, se, end, view);
  const { requested, sides } = resizeRequest(box, se.corner, se, end);
  const stops = edgeStops(requested, resized.area, view, sides);
  assert.deepEqual(stops.map(stop => [stop.side, stop.over]), [["right", 180]]);
});

test("메모를 옆으로 끌어도 글자 비율 때문에 아래 끝에서 멈추면 아래쪽을 알린다", () => {
  const memo = { tool: "memo", area: { x: 180, y: 440, width: 100, height: 50 }, text: "확인", fontSize: 20, bold: false, color: "#ffffff" };
  const se = handles(memo, 1, view).find(handle => handle.corner.id === "se");
  const end = { x: se.x + 400, y: se.y };
  const resized = resizeMark(memo, se.corner, se, end, view);
  assert.deepEqual(resized.area, { x: 180, y: 440, width: 120, height: 60 });
  const { requested, sides } = resizeRequest(memo, se.corner, se, end);
  assert.deepEqual(edgeStops(requested, resized.area, view, sides).map(stop => [stop.side, stop.over]), [["bottom", 150]]);
});

test("반대쪽을 지나 줄여 최소 크기에서 멈춘 것은 이미지 끝이 아니므로 알리지 않는다", () => {
  const nw = handles(box, 1, view).find(handle => handle.corner.id === "nw");
  const end = { x: nw.x + 300, y: nw.y + 120 };
  const resized = resizeMark(box, nw.corner, nw, end, view);
  const { requested, sides } = resizeRequest(box, nw.corner, nw, end);
  assert.deepEqual(edgeStops(requested, resized.area, view, sides), []);
});

test("끝 너머로 더 밀수록 저항이 늘지만 한계를 넘지 않는다", () => {
  assert.equal(resistance(0, 6), 0);
  assert.ok(resistance(4, 6) < resistance(12, 6));
  assert.ok(resistance(1000, 6) <= 6);
});

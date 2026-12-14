import assert from "node:assert/strict";
import test from "node:test";
import { masonry as mac } from "../desktop/src/layout.ts";
import { masonry as windows } from "../windows/src/layout.ts";
import { visibleCells } from "./viewport.ts";

for (const [name, layout] of [["Mac", mac], ["Windows", windows]]) {
  test(`${name}에서 긴 사진과 화면 양 끝에 걸친 칸을 모두 찾는다`, () => {
    const items = Array.from({ length: 1000 }, (_, id) => ({
      id: String(id), width: 100, height: [300, 10, 56, 75][id % 4],
    }));
    const { cells, height } = layout(items, 418, 100, 6);
    const tallest = Math.max(...cells.map(cell => cell.height));
    for (const from of [0, tallest, 1280, height - 700, height, height + 1, 0]) {
      const to = from + 700;
      const expected = cells.filter(cell => cell.y <= to && cell.y + cell.height >= from);
      assert.deepEqual(visibleCells(cells, tallest, from, to), expected);
    }
    assert.deepEqual(visibleCells([], 0, 0, 700), []);
  });
}

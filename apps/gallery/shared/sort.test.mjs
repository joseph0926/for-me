import assert from "node:assert/strict";
import test from "node:test";
import { defaultSort, orderedGroups } from "./sort.ts";

const sample = { modifiedMs: 600, createdMs: 400, name: "사진2", path: "", tags: [], note: "", trashOrder: 0 };
const items = [
  { ...sample, id: 5, modifiedMs: 0, createdMs: 900 },
  { ...sample, id: 4, name: "사진10" },
  { ...sample, id: 3, path: "여행/사진2" },
  { ...sample, id: 2, path: "가족/사진2" },
  { ...sample, id: 1, modifiedMs: 100, createdMs: 0 },
];
for (const [key, forward, reverse] of [
  ["modified", [2, 3, 4, 1, 5], [1, 2, 3, 4, 5]],
  ["created", [5, 2, 3, 4, 1], [2, 3, 4, 5, 1]],
  ["name", [2, 3, 1, 5, 4], [4, 2, 3, 1, 5]],
]) {
  test(key, () => {
    for (const reversed of [false, true]) {
      const sort = { key, reversed: { ...defaultSort.reversed, [key]: reversed } };
      const groups = orderedGroups(items, sort, false, "");
      assert.deepEqual(groups.flatMap(group => group.items.map(item => item.id)), reversed ? reverse : forward);
      assert.equal(groups.at(-1).label, key === "name" ? "" : "시간 정보 없음");
    }
  });
}

test("검색과 휴지통은 전용 순서를 따른다", () => {
  const rows = [{ ...sample, id: 1, tags: ["여행"], trashOrder: 3 }, { ...sample, name: "여행", id: 2, trashOrder: 1 }];
  assert.deepEqual(orderedGroups(rows, defaultSort, false, "여행")[0].items.map(i => i.id), [2, 1]);
  assert.deepEqual(orderedGroups(rows, defaultSort, true, "")[0].items.map(i => i.id), [1, 2]);
});

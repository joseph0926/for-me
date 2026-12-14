import test from "node:test";
import assert from "node:assert/strict";
import { applyEdit, enqueueEdit, favoriteEdit } from "./edits.ts";
import { afterRemoval, gridKey, selectItems, visibleItems } from "./navigation.ts";

const photos = [
  { id: "a", favorite: true, note: "저장한 메모", tags: [], rating: 1 },
  { id: "b", favorite: true, note: "", tags: [], rating: 0 },
  { id: "c", favorite: false, note: "", tags: [], rating: 0 },
];

test("즐겨찾기에서 빠진 사진은 닫히고 모든 항목으로 돌아가도 다시 열리지 않는다", () => {
  const updated = applyEdit(photos, favoriteEdit(photos, ["a"]));
  const favorites = visibleItems(updated.filter((item) => item.favorite), ["a"], "a");
  assert.equal(favorites.viewerId, null);
  assert.equal(favorites.viewerIndex, -1);
  assert.equal(favorites.visibleSelection.length, 0);
  assert.equal(visibleItems(updated, [], favorites.viewerId).viewerId, null);
  let focus;
  const arrow = { key: "ArrowRight", preventDefault() {}, target: { closest: () => null } };
  gridKey(arrow, favorites.orderedIds, favorites.selectedSet, "a", false, { select(id) { focus = id; } });
  assert.equal(focus, "b");
});

test("범위를 추가하고 가운데나 마지막 사진을 지울 때 남은 사진으로 이동한다", () => {
  const ids = ["a", "b", "c"];
  const selection = selectItems(ids, ["a"], "c", "b", { toggle: true, range: true });
  assert.deepEqual(selection.selected, ids);
  assert.equal(selection.anchor, "c");
  assert.equal(afterRemoval(ids, 1, ["a", "b"]), "c");
  assert.equal(afterRemoval(ids, 2, ["c"]), "b");
  assert.equal(afterRemoval(ids, 1, ids), null);
});

test("저장에 실패한 메모는 원래대로 돌아가고 뒤이은 별점에 섞이지 않는다", async () => {
  const queue = { current: Promise.resolve() };
  let saved = photos;
  let pending = [];
  const errors = [];
  const written = [];
  const save = async (op) => {
    if (op.type === "note") throw new Error("저장 실패");
    written.push(applyEdit(saved, op)[0]);
  };
  for (const op of [
    { type: "note", id: "a", note: "임시 메모" },
    { type: "patch", ids: ["a"], patch: { rating: 5 } },
  ]) {
    enqueueEdit(queue, update => { pending = update(pending); }, op, save,
      edit => { saved = applyEdit(saved, edit); }, message => errors.push(message));
  }
  assert.equal(pending.reduce(applyEdit, saved)[0].note, "임시 메모");
  await queue.current;
  assert.equal(errors.length, 1);
  assert.deepEqual(pending, []);
  assert.deepEqual(written, [{ ...photos[0], rating: 5 }]);
  assert.deepEqual(saved[0], written[0]);
});

test("두 장에 같은 태그를 두 번 추가해도 하나씩만 남고 한 장에서만 뺄 수 있다", () => {
  const add = { type: "addTag", ids: ["a", "b"], tag: "여행" };
  const tagged = applyEdit(applyEdit(photos, add), add);
  const updated = applyEdit(tagged, { type: "removeTag", id: "b", tag: "여행" });
  assert.deepEqual(updated.map(item => item.tags), [["여행"], [], []]);
  assert.equal(applyEdit(photos, favoriteEdit(photos, ["a", "c"]))[2].favorite, true);
});

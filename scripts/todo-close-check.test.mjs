import assert from "node:assert/strict";
import { test } from "node:test";
import { closedTitles, editedTodos, message, unfinishedRequests } from "./todo-close-check.mjs";

const journal = {
  apps: [{ id: "video", folder: "apps/video" }, { id: "today-ref", folder: "" }],
  records: [
    { id: "a", appId: "today-ref", kind: "request", title: "할 일: 모션 바닥 값 검증", stage: "open", deleted: false },
    { id: "b", appId: "today-ref", kind: "request", title: "할 일: 접근성 고치기", stage: "in_progress", deleted: false },
    { id: "c", appId: "today-ref", kind: "request", title: "할 일: 끝난 일", stage: "done", deleted: false },
    { id: "d", appId: "video", kind: "request", title: "할 일: 모션 바닥 값 검증", stage: "open", deleted: false },
    { id: "e", appId: "today-ref", kind: "request", title: "할 일: 지운 일", stage: "open", deleted: true },
  ],
};
const moved = [{ appId: "today-ref", file: "../today-ref/docs/scope.md" }];

test("편집에서 새로 닫힌 할 일만 고르고, 이미 닫혀 있던 줄과 다시 연 줄은 뺀다", () => {
  const edit = {
    old_string: "- [ ] **모션 바닥 값 검증.** 설명\n- [x] **끝난 일.** 설명\n- [x] **다시 연 일.**",
    new_string: "- [x] **모션 바닥 값 검증.** 설명\n- [x] **끝난 일.** 설명\n- [ ] **다시 연 일.**",
  };
  assert.deepEqual([...closedTitles(edit)], ["모션 바닥 값 검증"]);
  const multi = { edits: [{ old_string: "- [ ] 첫째. 설명", new_string: "- [x] 첫째. 설명" }, { old_string: "a", new_string: "b" }] };
  assert.deepEqual([...closedTitles(multi)], ["첫째"]);
  assert.deepEqual([...closedTitles({ content: "- [x] **새 파일의 일.**\n- [ ] 열린 일." })], ["새 파일의 일"]);
});

test("닫은 할 일과 같은 앱, 같은 제목의 끝나지 않은 요청을 진행 중까지 찾는다", () => {
  const titles = new Set(["모션 바닥 값 검증", "접근성 고치기", "끝난 일", "지운 일"]);
  const docs = [...titles].map((title) => ({ title, done: true, appId: "today-ref" }));
  const otherDoc = { title: "모션 바닥 값 검증", done: false, file: "apps/video/docs/other.md" };
  docs.push(otherDoc);
  const found = unfinishedRequests(journal, "../today-ref/docs/scope.md", titles, docs, moved);
  assert.deepEqual(found.map((r) => r.id), ["a", "b"]);
  docs.push({ title: "모션 바닥 값 검증", done: true, file: "apps/video/docs/scope.md" });
  assert.deepEqual(unfinishedRequests(journal, "apps/video/docs/scope.md", titles, docs, moved), []);
  otherDoc.done = true;
  assert.deepEqual(unfinishedRequests(journal, "apps/video/docs/scope.md", titles, docs, moved).map((r) => r.id), ["d"]);
  assert.deepEqual(unfinishedRequests(journal, "docs/agent-workspace.md", titles, docs, moved), []);
  assert.match(message(found), /기록 a, 지금 open/);
  assert.match(message(found), /record\.update/);
});

test("Codex apply_patch 본문에서 파일마다 새로 닫힌 할 일을 고르고 지운 파일은 뺀다", () => {
  const patch = [
    "*** Begin Patch",
    "*** Update File: docs/scope.md",
    "@@",
    " - [x] **이미 끝난 일.** 문맥",
    "-- [ ] **모션 바닥 값 검증.** 설명",
    "+- [x] **모션 바닥 값 검증.** 설명",
    "+  - 2026-12-07 완료",
    "*** Update File: old.md",
    "*** Move to: apps/video/docs/scope.md",
    "@@",
    "-- [ ] 옮긴 파일의 일. 설명",
    "+- [x] 옮긴 파일의 일. 설명",
    "*** Add File: notes.md",
    "+- [x] **새 파일의 일.**",
    "*** Delete File: gone.md",
    "*** End Patch",
  ].join("\n");
  const edits = editedTodos({ tool_name: "apply_patch", tool_input: { command: patch } });
  assert.deepEqual(edits.map((e) => [e.path, [...e.titles]]), [
    ["docs/scope.md", ["모션 바닥 값 검증"]],
    ["apps/video/docs/scope.md", ["옮긴 파일의 일"]],
    ["notes.md", ["새 파일의 일"]],
  ]);
  // Claude Code 입력은 file_path로 온다.
  const claude = editedTodos({ tool_name: "Edit", tool_input: { file_path: "/a/scope.md", old_string: "- [ ] 일.", new_string: "- [x] 일." } });
  assert.deepEqual(claude.map((e) => [e.path, [...e.titles]]), [["/a/scope.md", ["일"]]]);
  assert.deepEqual(editedTodos({ tool_name: "apply_patch", tool_input: {} }), []);
});

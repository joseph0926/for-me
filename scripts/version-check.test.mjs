import assert from "node:assert/strict";
import { test } from "node:test";
import { isFeatureChange, missingBumps, touchedProducts } from "./version-check.mjs";

const json = (file) => ({ file, jsonKey: "version" });
const gif = { id: "gif", name: "gif", dir: "apps/gif", version: json("tauri.conf.json"), sources: ["src", "src-tauri"] };
const galleryMac = { id: "mac", name: "Mac", dir: "apps/gallery", version: json("desktop/tauri.conf.json"), sources: ["desktop/src", "shared"] };
const galleryWindows = { id: "win", name: "Windows", dir: "apps/gallery/windows", version: json("tauri.conf.json"), sources: ["src", "../shared"] };
const reader = { id: "reader", name: "reader", dir: "apps/reader", version: json("package.json") };
const otherRepo = { id: "other", name: "other", dir: "../other", version: json("package.json") };
const all = [gif, galleryMac, galleryWindows, reader, otherRepo];

test("feat, fix와 제목에 !가 붙은 커밋만 기능 변경으로 본다", () => {
  for (const subject of ["feat: 녹화", "fix(gif): 영역", "refactor!: 저장 형식 변경", "feat(gif)!: 설정 삭제"]) assert.ok(isFeatureChange(subject), subject);
  for (const subject of ["docs: 기록", "chore: 버전 갱신", "test: 검사", "refactor: 정리", "Merge branch 'main'", "feature: 오타"]) {
    assert.ok(!isFeatureChange(subject), subject);
  }
});

test("문서를 뺀 소스가 바뀐 제품만 고르고, 공유 폴더는 그 폴더를 쓰는 제품 모두에 든다", () => {
  const ids = (files) => touchedProducts(all, files).map((product) => product.id);
  assert.deepEqual(ids(["apps/gif/src/main.ts"]), ["gif"]);
  assert.deepEqual(ids(["apps/gif/README.md", "apps/gif/docs/qa.md", "apps/gif/src/docs/notes.txt"]), []);
  assert.deepEqual(ids(["apps/gallery/shared/sort.ts"]), ["mac", "win"]);
  assert.deepEqual(ids(["apps/gallery/android/Main.kt"]), []);
  // sources가 없는 제품은 제품 폴더 전체를 본다.
  assert.deepEqual(ids(["apps/reader/web/app.js"]), ["reader"]);
  assert.deepEqual(ids(["apps/readerx/app.js", "../other/src/a.ts", "apps/gift/src/a.ts"]), []);
});

// 범위의 처음(base)과 끝(tip)의 버전을 제품별로 정해 둔다.
function versions(table) {
  return (ref, product) => table[ref]?.[product.id] ?? null;
}

test("기능을 바꾼 제품의 버전이 범위의 처음과 끝에서 같으면 알리고, 버전을 올린 커밋이 따로 있어도 통과한다", () => {
  const commits = [
    { subject: "feat: MP4 녹화", files: ["apps/gif/src/record.ts"] },
    { subject: "fix: 정렬", files: ["apps/gallery/shared/sort.ts"] },
    { subject: "chore: 정리", files: ["apps/reader/src/a.ts"] },
  ];
  const missing = missingBumps(all, commits, versions({ base: { gif: "0.1.0", mac: "0.6.0", win: "0.3.0", reader: "0.1.0" }, tip: { gif: "0.1.0", mac: "0.6.1", win: "0.3.0", reader: "0.1.0" } }), "base", "tip");
  assert.deepEqual(missing.map((item) => [item.product.id, item.version, item.subjects]), [
    ["gif", "0.1.0", ["feat: MP4 녹화"]],
    ["win", "0.3.0", ["fix: 정렬"]],
  ]);

  const bumped = missingBumps(all, [...commits, { subject: "chore: 버전 갱신", files: ["apps/gif/tauri.conf.json"] }],
    versions({ base: { gif: "0.1.0", win: "0.3.0" }, tip: { gif: "0.2.0", win: "0.3.1" } }), "base", "tip");
  assert.deepEqual(bumped, []);
});

test("범위의 처음에 없던 제품은 새로 만든 것이라 버전을 비교하지 않는다", () => {
  const commits = [{ subject: "feat: 첫 화면", files: ["apps/gif/src/main.ts"] }];
  assert.deepEqual(missingBumps(all, commits, versions({ tip: { gif: "0.1.0" } }), "base", "tip"), []);
});

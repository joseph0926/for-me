import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { Store } from "../apps/journal/src/store.mjs";
import { closeBehind, closeNoteTitle } from "./todos.mjs";

function temporaryRoot(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "for-me-cli-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("링크로 접근한 두 스크립트도 인자를 검사한다", (t) => {
  const link = join(temporaryRoot(t), "scripts");
  symlinkSync(import.meta.dirname, link, "junction");
  for (const script of ["build-status.mjs", "todos.mjs"]) {
    const result = spawnSync(process.execPath, [join(link, script), "--invalid"], { encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /알 수 없는 인자/);
  }
});

// 거울(tools/mirror)이 이 출력으로 머신별 할 일을 만든다. 대조하지 않은 것과 어긋남 0건을 구분해야 한다.
test("--json은 기록이 없으면 journal을 null로, 문서에 없는 요청은 어긋남으로 낸다", async (t) => {
  const root = temporaryRoot(t);
  const scripts = join(root, "scripts");
  mkdirSync(scripts);
  copyFileSync(join(import.meta.dirname, "todos.mjs"), join(scripts, "todos.mjs"));
  const journal = join(root, "apps", "journal");
  cpSync(new URL("../apps/journal/src/", import.meta.url), join(journal, "src"), {
    recursive: true,
    filter: (path) => basename(path) === "src" || path.endsWith(".mjs"),
  });

  const empty = spawnSync(process.execPath, [join(scripts, "todos.mjs"), "--json"], { encoding: "utf8" });
  assert.equal(empty.status, 0);
  assert.equal(JSON.parse(empty.stdout).journal, null);

  const store = new Store(join(journal, "data"));
  await store.initialize();
  await store.execute({
    operationId: "open-request",
    expectedRevision: 0,
    actor: "user",
    command: "record.create",
    data: { appId: "video", kind: "request", title: "할 일: 자막 확인", body: "시험", authority: "user", stage: "open" },
  });
  const result = spawnSync(process.execPath, [join(scripts, "todos.mjs"), "--json"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.journal, { revision: 1 });
  assert.equal(report.problems.length, 1);
  assert.equal(report.problems[0].kind, "doc-missing");
  assert.equal(report.problems[0].title, "자막 확인");
});

test("1 MiB를 넘는 기록도 끝까지 읽고 문서와 대조한다", async (t) => {
  const root = temporaryRoot(t);
  const scripts = join(root, "scripts");
  mkdirSync(scripts);
  copyFileSync(join(import.meta.dirname, "todos.mjs"), join(scripts, "todos.mjs"));
  const journal = join(root, "apps", "journal");
  cpSync(new URL("../apps/journal/src/", import.meta.url), join(journal, "src"), {
    recursive: true,
    filter: (path) => basename(path) === "src" || path.endsWith(".mjs"),
  });
  const store = new Store(join(journal, "data"));
  await store.initialize();
  for (let i = 0; i < 12; i++) {
    await store.execute({
      operationId: `large-record-${i}`,
      expectedRevision: i,
      actor: "user",
      command: "record.create",
      data: { appId: "video", kind: "use", title: "시험", body: "가".repeat(18000), authority: "user" },
    });
  }
  const read = spawnSync(process.execPath, [join(journal, "src", "cli.mjs"), "read"], { maxBuffer: 4 * 1024 * 1024 });
  assert.equal(read.status, 0);
  assert.ok(read.stdout.length > 1024 * 1024);
  const result = spawnSync(process.execPath, [join(scripts, "todos.mjs")], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /어긋남 없음 \(revision 12\)/);
});

// 다른 머신에서 끝내 문서만 완료인 요청을 닫는다. 판단이 필요한 다른 어긋남은 그대로 둔다.
test("--close-behind는 문서가 완료인 요청만 닫고 반영 기록을 한 번만 남긴다", async (t) => {
  const root = temporaryRoot(t);
  const scripts = join(root, "scripts");
  mkdirSync(scripts);
  copyFileSync(join(import.meta.dirname, "todos.mjs"), join(scripts, "todos.mjs"));
  const journal = join(root, "apps", "journal");
  cpSync(new URL("../apps/journal/src/", import.meta.url), join(journal, "src"), {
    recursive: true,
    filter: (path) => basename(path) === "src" || path.endsWith(".mjs"),
  });
  mkdirSync(join(root, "apps", "video", "docs"), { recursive: true });
  writeFileSync(join(root, "apps", "video", "docs", "scope.md"), "- [x] **자막 확인.** 끝남\n- [x] **화면 정리.** 끝남\n- [x] **음량.** 예전 일\n- [ ] **음량.** 현재 일\n");
  const store = new Store(join(journal, "data"));
  await store.initialize();
  const create = async (operationId, data) => (await store.execute({
    operationId, expectedRevision: (await store.read()).revision, actor: "user", command: "record.create",
    data: { appId: "video", body: "시험", authority: "user", ...data },
  })).id;
  const subtitle = await create("subtitle", { kind: "request", title: "할 일: 자막 확인", stage: "open" });
  // 앞선 실행이 반영 기록을 남기고 단계를 바꾸기 전에 멈춘 요청
  const screen = await create("screen", { kind: "request", title: "할 일: 화면 정리", stage: "open" });
  await create("screen-note", { kind: "followup", parentId: screen, title: closeNoteTitle, stage: "done" });
  const volume = await create("volume", { kind: "request", title: "할 일: 음량", stage: "open" });
  const missing = await create("missing", { kind: "request", title: "할 일: 문서에 없는 일", stage: "open" });

  const run = (...args) => spawnSync(process.execPath, [join(scripts, "todos.mjs"), ...args], { encoding: "utf8" });
  assert.equal(run("--close-behind", "--docs-only").status, 2);
  const result = run("--json", "--close-behind");
  assert.equal(result.status, 1, result.stdout);
  assert.deepEqual(JSON.parse(result.stdout).problems.map((p) => p.kind), ["doc-missing"]);

  const after = await store.read();
  const byId = new Map(after.records.map((record) => [record.id, record]));
  assert.equal(byId.get(subtitle).stage, "done");
  assert.equal(byId.get(screen).stage, "done");
  assert.equal(byId.get(missing).stage, "open");
  assert.equal(byId.get(volume).stage, "open");
  const notes = (parent) => after.records.filter((r) => r.parentId === parent && r.title === closeNoteTitle);
  assert.deepEqual(notes(subtitle).map((r) => [r.kind, r.authority, r.source]), [["followup", "verified", "apps/video/docs/scope.md:1"]]);
  assert.equal(notes(screen).length, 1);

  assert.equal(run("--close-behind").status, 1);
  assert.equal((await store.read()).revision, after.revision);
});

test("요청을 닫는 쓰기가 실패해도 후속 기록에는 문서에서 확인한 사실만 남는다", () => {
  const record = { id: "r", appId: "video", stage: "open" };
  const doc = { file: "apps/video/docs/scope.md", line: 7 };
  const notes = [];
  const result = closeBehind({ records: [], revision: 1 }, [{ kind: "journal-behind", record, doc }], (op) => {
    if (op.command === "record.update") throw new Error("기록 충돌");
    notes.push(op.data);
    return { revision: 2 };
  }, "2026-12-09");
  assert.equal(result.failed.record.id, "r");
  assert.deepEqual(result.closed, []);
  assert.equal(notes[0].body, "apps/video/docs/scope.md:7에서 완료 표시(- [x])를 확인했다.");
});

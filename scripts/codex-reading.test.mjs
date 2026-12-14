import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseNotes } from "../apps/agent-workspace/src/notes.ts";
import { exposure, readJsonl } from "./reading-notes.mjs";

function fixture(t, { shell = false } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "codex-reading-test-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, "project");
  const data = join(dir, "data");
  const scripts = join(cwd, "scripts");
  mkdirSync(scripts, { recursive: true });
  for (const name of ["reading-notes.mjs", "codex-reading.mjs"]) {
    copyFileSync(join(import.meta.dirname, name), join(scripts, name));
  }
  const file = join(cwd, "a.js");
  writeFileSync(file, "const first = 1;\n" + "use(first);\n".repeat(21));
  writeFileSync(join(cwd, "b.js"), "use(2);\n");
  // os.tmpdir()은 macOS에서 TMPDIR, Windows에서 TEMP와 TMP를 읽는다.
  const env = { ...process.env, TMPDIR: dir, TEMP: dir, TMP: dir, AGENT_WORKSPACE_DIR: data };
  if (shell) {
    // 새 Git 저장소를 만들지 않고 임시 폴더의 파일만 조회한다.
    env.GIT_DIR = execFileSync("git", ["rev-parse", "--absolute-git-dir"], { cwd: import.meta.dirname, encoding: "utf8" }).trim();
    env.GIT_WORK_TREE = cwd;
    env.GIT_OPTIONAL_LOCKS = "0";
  }
  const run = (args, input) => spawnSync(process.execPath, args, { cwd, input, env, encoding: "utf8" });
  const script = join(scripts, "codex-reading.mjs");
  const bash = (name, call = "call-1", extra = {}) => hook(name, {
    tool_name: "Bash", tool_use_id: call, ...extra,
  });
  function hook(name, extra = {}) {
    const input = { cwd, session_id: "one", turn_id: "a", hook_event_name: name, ...extra };
    const result = run([script, "hook"], JSON.stringify(input));
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  const edit = (lines = "M a.js", extra = {}) => hook("PostToolUse", {
    tool_name: "apply_patch",
    tool_response: "Exit code: 0\nWall time: 0.1 seconds\nOutput:\nSuccess. Updated the following files:\n" + lines + "\n",
    ...extra,
  });
  function key(result) {
    const message = result.hookSpecificOutput?.additionalContext ?? result.reason ?? "";
    assert.match(message, /codex-reading\.mjs" [a-f0-9]{32} add/);
    return message.match(/" ([a-f0-9]{32}) add/)[1];
  }
  return {
    dir, data, file, cwd, hook, edit, key, bash,
    choose: (id, ...args) => run([script, id, ...args]).status,
    notes: () => readJsonl(join(data, "notes.jsonl")),
    events: () => readJsonl(join(data, "hook.jsonl")),
    pending: () => readdirSync(dir).filter((name) => name.startsWith("forme-reading-")),
    stats: () => run([join(scripts, "reading-notes.mjs"), "stats", "--agent", "codex"]).stdout,
  };
}

test("프로젝트가 터미널 명령의 실행 전후와 기존 편집 도구를 각각 한 번 감지한다", () => {
  const { hooks } = JSON.parse(readFileSync(join(import.meta.dirname, "../.codex/hooks.json"), "utf8"));
  for (const [event, name] of [["PreToolUse", "Bash"], ["PostToolUse", "Bash"], ["PostToolUse", "apply_patch"]]) {
    const matching = (hooks[event] ?? []).filter((group) => new RegExp(group.matcher).test(name))
      .flatMap((group) => group.hooks).filter((entry) => entry.command.includes("codex-reading.mjs hook"));
    assert.equal(matching.length, 1, event + " " + name);
  }
});

test("Python이 기존 코드와 새 파일을 직접 쓰면 안내하고 선택이 빠졌을 때 한 번만 보완한다", (t) => {
  const f = fixture(t, { shell: true });
  const command = 'from pathlib import Path\nPath("a.js").write_text("const edited = 2;\\n")\nPath("new.ts").write_text("use(3);")';
  const args = { tool_input: { command } };
  assert.deepEqual(f.bash("PreToolUse", "py", args), {});
  execFileSync("python3", ["-B", "-c", command], { cwd: f.cwd });
  const id = f.key(f.bash("PostToolUse", "py", args));
  assert.equal(f.choose(id, "add", "b.js", "1", "design", "이전 변경"), 2);
  const retry = f.hook("Stop");
  assert.equal(retry.decision, "block");
  assert.equal(f.key(retry), id);
  assert.equal(f.choose(id, "add", "a.js", "1", "wrong", "변경값 확인"), 0);
  assert.deepEqual(f.hook("Stop", { stop_hook_active: true }), {});
  assert.deepEqual(f.hook("Stop"), {});
  assert.deepEqual(f.events().map((e) => e.outcome), ["blocked", "recorded-after-block"]);
  assert.deepEqual(parseNotes(f.notes()).map((n) => n.code), [["const edited = 2;"]]);
  assert.deepEqual(f.pending(), []);
});

test("변경 없는 명령, 중단, 감시 시작 누락과 문서 수정은 읽을거리를 요구하지 않는다", (t) => {
  const f = fixture(t, { shell: true });
  assert.deepEqual(f.bash("PostToolUse"), {});
  f.bash("PreToolUse");
  writeFileSync(join(f.cwd, "note.md"), "문서");
  writeFileSync(join(f.cwd, "secret.js"), "example");
  assert.deepEqual(f.bash("PostToolUse"), {});
  assert.deepEqual(f.hook("Stop"), {});
  assert.deepEqual(f.pending(), []);
  f.bash("PreToolUse", "unfinished");
  assert.equal(f.pending().length, 1);
  assert.deepEqual(f.hook("Interrupt"), {});
  assert.deepEqual(f.bash("PostToolUse", "unfinished"), {});
  assert.deepEqual(f.pending(), []);
  assert.equal(existsSync(f.data), false);
});

test("명령별 시작 상태를 구분하고 편집 도구와 섞어도 마지막 변경을 한 번만 남긴다", (t) => {
  const f = fixture(t, { shell: true });
  f.bash("PreToolUse", "long");
  writeFileSync(join(f.cwd, "new.ts"), "use(3);");
  f.bash("PreToolUse", "short");
  assert.deepEqual(f.bash("PostToolUse", "short"), {});
  const id = f.key(f.bash("PostToolUse", "long", { tool_response: { exit_code: 1 } }));
  assert.deepEqual(f.edit(), {});
  f.bash("PreToolUse", "last");
  writeFileSync(join(f.cwd, "new.ts"), "use(42);");
  assert.deepEqual(f.bash("PostToolUse", "last"), {});
  assert.equal(f.choose(id, "add", "new.ts", "1", "design", "새 파일"), 0);
  assert.deepEqual(f.hook("Stop"), {});
  assert.deepEqual(f.notes().map((note) => note.code), [["use(42);"]]);
  assert.deepEqual(f.pending(), []);
});

test("같은 작업에서 여러 번 편집해도 한 건만 남기고 앱이 읽을 수 있다", (t) => {
  const f = fixture(t);
  const id = f.key(f.edit("A b.js"));
  assert.deepEqual(f.edit(), {});
  assert.equal(f.choose(id, "add", "a.js", "2-22", "design", "범위 초과"), 2);
  assert.equal(f.choose(id, "add", "a.js", "2-21", "design", "첫 값을 유지한다"), 0);
  assert.equal(f.choose(id, "skip", "중복"), 2);
  assert.deepEqual(f.notes(), []);
  assert.deepEqual(f.hook("Stop"), {});
  assert.deepEqual(f.hook("Stop"), {});
  const continued = f.key(f.edit());
  assert.equal(f.choose(continued, "skip", "다른 자동화가 연장한 작업"), 0);
  assert.deepEqual(f.hook("Stop", { stop_hook_active: true }), {});
  assert.equal(f.notes().length, 1);
  const [note] = parseNotes(f.notes());
  assert.equal(note.code.length, 20);
  assert.equal(note.outside[0].line, 1);
  assert.equal(note.why, "첫 값을 유지한다");
  assert.deepEqual(f.pending(), []);
  assert.deepEqual(f.events().map((row) => row.outcome), ["recorded"]);
});

test("서로 다른 대화와 같은 대화의 다른 요청을 섞지 않고 빠진 선택만 한 번 보완한다", (t) => {
  const f = fixture(t);
  const other = { session_id: "two" };
  const next = { turn_id: "b" };
  const id = f.key(f.edit());
  const another = f.key(f.edit("M b.js", other));
  f.edit("M a.js", next);
  assert.equal(f.choose(id, "add", "b.js", "1", "wrong", "다른 대화"), 2);
  assert.equal(f.choose(another, "skip", "이름 변경"), 0);
  assert.deepEqual(f.hook("Stop", other), {});
  const retry = f.hook("Stop");
  assert.equal(retry.decision, "block");
  assert.equal(f.key(retry), id);
  assert.equal(f.choose(id, "add", "a.js", "1-2", "unsure", "경계 확인"), 0);
  assert.deepEqual(f.hook("Stop", { stop_hook_active: true }), {});
  assert.equal(f.hook("Stop", next).decision, "block");
  assert.deepEqual(f.hook("Stop", next), {});
  assert.deepEqual(f.events().map((row) => row.outcome),
    ["recorded", "blocked", "recorded-after-block", "blocked", "missing-after-block"]);
  assert.ok(f.events()[2].extraTurnMs >= 0);
  assert.deepEqual(f.notes().map((r) => [r.agent, r.sessionId, r.type]), [["codex", "two", "skip"], ["codex", "one", "note"]]);
  assert.match(f.stats(), /코드를 고친 턴 3개/);
  assert.deepEqual(f.pending(), []);
});

test("분석, 문서, 삭제, 실패, 저장소 밖, 링크, 숨김 파일은 기록하지 않는다", (t) => {
  const f = fixture(t);
  const outside = join(f.dir, "outside.js");
  writeFileSync(outside, "example");
  let link = "link.js";
  try {
    symlinkSync(outside, join(f.cwd, link));
  } catch (error) {
    // Windows는 개발자 모드나 관리자 권한 없이 파일 링크를 거절한다. 폴더 연결은 권한 없이 만들 수 있다.
    if (process.platform !== "win32" || error.code !== "EPERM") throw error;
    symlinkSync(f.dir, join(f.cwd, "linked"), "junction");
    link = "linked/outside.js";
  }
  for (const name of ["note.md", ".hidden.js", "credentials.js"]) writeFileSync(join(f.cwd, name), "");
  assert.deepEqual(f.edit("M note.md\nM .hidden.js\nM credentials.js\nD a.js\nM " + link + "\nA ../outside.js"), {});
  assert.deepEqual(f.edit("M a.js", { tool_response: "Exit code: 1\nfailed" }), {});
  assert.deepEqual(f.edit("M a.js", { tool_response: "Exit code: 1\nSuccess. Updated the following files:\nM a.js" }), {});
  assert.deepEqual(f.edit("M a.js", { turn_id: null }), {});
  assert.deepEqual(f.edit("M " + f.file, { cwd: f.dir }), {});
  assert.deepEqual(f.hook("Stop"), {});
  assert.deepEqual(f.pending(), []);
  assert.equal(existsSync(f.data), false);
});

test("선택했어도 중단하거나 파일이 바뀌면 코드를 저장하지 않는다", (t) => {
  const f = fixture(t);
  const id = f.key(f.edit());
  assert.equal(f.choose(id, "add", "a.js", "1", "design", "선택"), 0);
  assert.deepEqual(f.hook("Interrupt"), {});
  assert.deepEqual(f.hook("Stop"), {});
  assert.equal(existsSync(f.data), false);
  const next = { turn_id: "b" };
  const second = f.key(f.edit("M a.js", next));
  assert.equal(f.choose(second, "add", "a.js", "1", "design", "선택"), 0);
  writeFileSync(f.file, "other();");
  assert.ok(f.hook("Stop", next).systemMessage);
  assert.deepEqual(f.notes(), []);
  assert.deepEqual(f.pending(), []);
});

test("민감한 선언 줄과 기록 장애는 작업을 되돌리지 않는다", (t) => {
  const f = fixture(t);
  writeFileSync(f.file, 'const password = "example";\nuse(password);');
  const id = f.key(f.edit());
  assert.equal(f.choose(id, "skip", 'password = "example"'), 2);
  assert.equal(f.choose(id, "add", "a.js", "2", "design", "선택"), 0);
  assert.ok(f.hook("Stop").systemMessage);
  assert.deepEqual(f.notes(), []);
  assert.match(f.stats(), /기록 실패 1/);
  mkdirSync(join(f.data, "notes.jsonl"));
  const next = { turn_id: "b" };
  const second = f.key(f.edit("M b.js", next));
  assert.equal(f.choose(second, "skip", "생략"), 0);
  assert.ok(f.hook("Stop", next).systemMessage);
  assert.deepEqual(f.pending(), []);
});

test("최근 7일의 Codex 읽을거리만 모으고 10초를 넘긴 보기를 읽을거리마다 한 번 센다", (t) => {
  const f = fixture(t);
  assert.match(f.stats(), /집계 대상 없음/);
  const notes = ["a", "b", "c"].map((id) => ({ type: "note", id, agent: "codex", at: new Date().toISOString() }));
  const view = (viewId, noteId, visibleMs) => ({ viewId, noteId, visibleMs });
  const reads = [view("1", "a", 10000), view("1", "a", 10001), view("2", "a", 15000), view("3", "b", 10000),
    view("4", "c", 6000), view("5", "c", 6000), view("6", "other", 30000)];
  assert.deepEqual(exposure(notes, reads), { count: 1, total: 3 });
  mkdirSync(f.data);
  const rows = [...notes, { ...notes[0], id: "other", agent: undefined }, { ...notes[0], id: "old", at: "2020-01-01" }];
  for (const [name, data] of [["notes", rows], ["reads", reads]]) {
    writeFileSync(join(f.data, name + ".jsonl"), data.map((r) => JSON.stringify(r)).join("\n"));
  }
  assert.match(f.stats(), /1\/3건 \(33.3%\)/);
});

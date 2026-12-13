import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildNote, changedLineNumbers, currentTurn, judgeStop, maxLines, outsideNames, summarizeTurns } from "./reading-notes.mjs";

const script = join(import.meta.dirname, "reading-notes.mjs");

function temporaryRoot(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "for-me-reading-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function sourceFile(root, lineCount) {
  const path = join(root, "sample.js");
  writeFileSync(path, Array.from({ length: lineCount }, (_, i) => `const line${i + 1} = ${i + 1};`).join("\n"));
  return path;
}

const human = (timestamp, content = "요청") => ({ type: "user", timestamp, origin: { kind: "human" }, message: { content } });
const edit = (name, file_path) => ({ type: "assistant", message: { content: [{ type: "tool_use", name, input: { file_path } }] } });

test("읽을거리는 기록 시점의 코드를 담고, 20줄 한도와 한 줄 이유를 지킨다", (t) => {
  const root = temporaryRoot(t);
  const file = sourceFile(root, 30);
  const base = { file, kind: "unsure", why: "빈 목록일 때의 분기를 실행해 보지 못함", cwd: root, sessionId: "s1" };

  const note = buildNote({ ...base, lines: "3-5" });
  assert.deepEqual(note.code, ["const line3 = 3;", "const line4 = 4;", "const line5 = 5;"]);
  assert.equal(note.startLine, 3);
  assert.equal(note.endLine, 5);
  assert.equal(note.sessionId, "s1");
  assert.deepEqual(note.outside, []);

  assert.equal(buildNote({ ...base, lines: `1-${maxLines}` }).code.length, maxLines);
  assert.throws(() => buildNote({ ...base, lines: `1-${maxLines + 1}` }), /20줄 이하/);
  assert.throws(() => buildNote({ ...base, lines: "29-31" }), /30줄입니다/);
  assert.throws(() => buildNote({ ...base, lines: "5-3" }), /줄 범위/);
  assert.throws(() => buildNote({ ...base, lines: "3-5", why: "첫 줄\n둘째 줄" }), /한 줄/);
  assert.throws(() => buildNote({ ...base, lines: "3-5", why: "  " }), /이유 한 줄/);
  assert.throws(() => buildNote({ ...base, lines: "3-5", kind: "etc" }), /--kind/);
  assert.throws(() => buildNote({ ...base, lines: "3-5", file: join(root, "none.js") }), /파일이 없습니다/);
});

test("바뀐 줄은 diff 묶음 머리줄의 새 파일 쪽 범위에서 읽는다", () => {
  const diff = [
    "@@ -10,2 +10,3 @@ function a() {",
    "@@ -20 +21 @@",
    "@@ -30,4 +30,0 @@",
    "+@@ -1 +99 @@ 는 머리줄이 아니라 추가된 내용",
  ].join("\n");
  assert.deepEqual([...changedLineNumbers(diff)], [10, 11, 12, 21]);
});

test("조각 밖에서 선언된 이름은 조각에 가장 가까운 선언 줄로 찾는다", () => {
  const lines = [
    'import { readFile } from "node:fs";',
    "function other(outcome) {",
    "  return outcome; // let ghost = 3;",
    "}",
    "function save(input, { retries }) {",
    "  const outcome = judge(input);",
    "  const [first, second] = input.items;",
    "  // const ghost = 1;",
    "  const last = history.at(-1);", // 9번 줄, 조각의 시작
    "  const label = 'ghost first';",
    "  write({ outcome, at: now(), key: second, ...rest });",
    "  if (last?.outcome === label) readFile(retries);",
    "  return finish(ghost, `total\\n`);", // 13번 줄, 조각의 끝
    "}",
    "function finish(value) {",
    "  return value;",
    "}",
    "const rest = [];",
    "const at = 0;",
    "const n = 1;",
    " * let ghost = 2;",
  ];
  // last와 label은 조각 안에서 선언했고, at과 key는 객체의 키, last?.outcome의 outcome은 속성이다.
  // 그래서 19번 줄의 at은 붙지 않는다. ghost의 선언은 주석(3번, 8번, 21번 줄)과 문자열에만 있고, 13번 줄의 \\n은 20번 줄의 n을 쓰는 것이 아니다. outcome의 선언은 다른 함수의 2번 줄이 아니라 가까운 6번 줄이다.
  // 조각 아래의 18번 줄(rest)은 다섯 줄 한도에서 밀린다.
  assert.deepEqual(outsideNames(lines, 9, 13), [
    { line: 1, names: ["readFile"], text: 'import { readFile } from "node:fs";' },
    { line: 5, names: ["retries"], text: "function save(input, { retries }) {" },
    { line: 6, names: ["outcome"], text: "const outcome = judge(input);" },
    { line: 7, names: ["second"], text: "const [first, second] = input.items;" },
    { line: 15, names: ["finish"], text: "function finish(value) {" },
  ]);
  assert.deepEqual(outsideNames(lines, 9, 13, 2).map((item) => item.line), [6, 7]);
  assert.deepEqual(outsideNames(lines, 9, 13, 10).map((item) => item.line), [1, 5, 6, 7, 15, 18]);
  // 한 선언 줄에서 나온 이름 둘은 한 줄로 묶는다.
  assert.deepEqual(outsideNames([...lines.slice(0, 13), "  use(first, second);", ...lines.slice(13)], 14, 14)[0].names, ["first", "second"]);
});

test("이번 턴은 사용자의 마지막 메시지 뒤에 편집 도구로 고친 코드 파일만 센다", () => {
  const entries = [
    human("2026-12-13T01:00:00.000Z"),
    edit("Edit", "/repo/old.ts"),
    human("2026-12-13T02:00:00.000Z"),
    edit("Write", "/repo/docs/plan.md"),
    edit("Edit", "/repo/src/app.ts"),
    edit("Edit", "/repo/src/app.ts"),
    edit("Read", "/repo/src/other.ts"),
    // 도구 결과, 끼워 넣은 안내, 요약 자리, 하위 에이전트의 메시지는 새 요청이 아니다.
    { type: "user", timestamp: "2026-12-13T02:01:00.000Z", message: { content: [{ type: "tool_result", content: "ok" }] } },
    { type: "user", timestamp: "2026-12-13T02:02:00.000Z", isMeta: true, message: { content: "안내" } },
    { type: "user", timestamp: "2026-12-13T02:03:00.000Z", isCompactSummary: true, message: { content: "This session is being continued" } },
    { type: "user", timestamp: "2026-12-13T02:04:00.000Z", isSidechain: true, origin: { kind: "human" }, message: { content: "하위 작업" } },
    { type: "user", timestamp: "2026-12-13T02:05:00.000Z", origin: { kind: "task-notification" }, message: { content: "작업 알림" } },
    { type: "user", timestamp: "2026-12-13T02:06:00.000Z", message: { content: "<task-notification>옛 형식 알림</task-notification>" } },
    edit("MultiEdit", "/repo/src/view.tsx"),
  ];
  assert.deepEqual(currentTurn(entries), {
    startedAt: "2026-12-13T02:00:00.000Z",
    editedFiles: ["/repo/src/app.ts", "/repo/src/view.tsx"],
  });
  assert.deepEqual(currentTurn([human("2026-12-13T03:00:00.000Z"), edit("Edit", "/repo/README.md")]).editedFiles, []);
});

test("훅은 코드를 고치고 남기지 않은 턴을 한 번만 되돌린다", () => {
  const turn = { startedAt: "2026-12-13T02:00:00.000Z", editedFiles: ["/repo/src/app.ts"] };
  const base = { turn, sessionId: "s1", records: [], turnEvents: [], stopHookActive: false };
  const noteAt = (at, sessionId = "s1") => ({ type: "note", sessionId, at });

  assert.equal(judgeStop({ ...base, turn: { ...turn, editedFiles: [] } }), "no-code-edit");
  assert.equal(judgeStop({ ...base, turn: { startedAt: null, editedFiles: [] } }), "no-code-edit");
  assert.equal(judgeStop(base), "blocked");
  assert.equal(judgeStop({ ...base, records: [noteAt("2026-12-13T02:10:00.000Z")] }), "recorded");
  assert.equal(judgeStop({ ...base, records: [{ ...noteAt("2026-12-13T02:10:00.000Z"), type: "skip" }] }), "recorded");
  // 이전 턴에 남긴 것과 다른 세션이 남긴 것은 이번 턴의 기록이 아니다.
  assert.equal(judgeStop({ ...base, records: [noteAt("2026-12-13T01:59:59.000Z")] }), "blocked");
  assert.equal(judgeStop({ ...base, records: [noteAt("2026-12-13T02:10:00.000Z", "s2")] }), "blocked");

  const blocked = [{ outcome: "blocked" }];
  assert.equal(judgeStop({ ...base, turnEvents: blocked, records: [noteAt("2026-12-13T02:10:00.000Z")] }), "recorded-after-block");
  assert.equal(judgeStop({ ...base, turnEvents: blocked }), "missing-after-block");
  assert.equal(judgeStop({ ...base, turnEvents: [...blocked, { outcome: "missing-after-block" }] }), "missing-after-block");
  assert.equal(judgeStop({ ...base, stopHookActive: true }), "missing-after-block");
});

test("집계는 훅이 여러 번 불린 턴을 한 번으로 센다", () => {
  const event = (turnStartedAt, outcome) => ({ sessionId: "s1", turnStartedAt, outcome });
  assert.deepEqual(
    summarizeTurns([
      event("t1", "no-code-edit"),
      event("t2", "recorded"),
      event("t2", "recorded"),
      event("t3", "blocked"),
      event("t3", "recorded-after-block"),
      event("t3", "recorded"),
      event("t4", "blocked"),
      event("t4", "missing-after-block"),
      event("t5", "no-code-edit"),
      event("t5", "recorded"),
    ]),
    { noCodeEdit: 1, self: 2, blocked: 2, recordedAfterBlock: 1, missingAfterBlock: 1 },
  );
});

test("등록한 세션에서만 훅이 되돌리고, 남긴 뒤에는 지나가며 걸린 시간을 적는다", (t) => {
  const root = temporaryRoot(t);
  const data = join(root, "data");
  const file = sourceFile(root, 30);
  const transcript = join(root, "session.jsonl");
  const turnStart = new Date(Date.now() - 60_000).toISOString();
  writeFileSync(transcript, [human(turnStart), edit("Edit", file)].map((entry) => JSON.stringify(entry)).join("\n"));

  const env = { ...process.env, AGENT_WORKSPACE_DIR: data };
  delete env.CLAUDE_CODE_SESSION_ID;
  const run = (args, input) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", cwd: root, env, input });
  const stop = (extra = {}) => run(["stop-hook"], JSON.stringify({ session_id: "s1", transcript_path: transcript, ...extra }));
  const hookLog = () => readFileSync(join(data, "hook.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));

  // 등록하지 않은 세션과 세션 ID가 없는 입력에는 아무것도 하지 않는다.
  assert.deepEqual([stop().status, stop().stdout], [0, ""]);
  assert.deepEqual([stop({ session_id: undefined }).status, stop({ session_id: undefined }).stdout], [0, ""]);
  assert.equal(existsSync(join(data, "hook.jsonl")), false);

  assert.equal(run(["enroll"]).status, 2);
  const enrolled = run(["enroll", "--session", "s1"]);
  assert.equal(enrolled.status, 0);
  assert.match(enrolled.stdout, /읽을거리 규칙/);

  const first = stop();
  assert.equal(first.status, 0);
  const decision = JSON.parse(first.stdout);
  assert.equal(decision.decision, "block");
  assert.match(decision.reason, /코드 파일 1개/);
  assert.match(decision.reason, /reading-notes\.mjs add --file/);

  const added = run(["add", "--file", file, "--lines", "3-5", "--kind", "design", "--why", "배열 대신 Map을 고름", "--session", "s1"]);
  assert.equal(added.status, 0, added.stderr);

  assert.deepEqual([stop().status, stop().stdout], [0, ""]);
  const events = hookLog();
  assert.deepEqual(events.map((event) => event.outcome), ["blocked", "recorded-after-block", "recorded-after-block"]);
  assert.equal(typeof events[1].extraTurnMs, "number");
  assert.equal(events[2].extraTurnMs, undefined);

  const listed = run(["list"]);
  assert.match(listed.stdout, /\[설계가 갈린 곳\]/);
  assert.match(listed.stdout, /이유: 배열 대신 Map을 고름/);
  assert.match(listed.stdout, /   4  const line4 = 4;/);
  const derived = join(root, "derived.js");
  writeFileSync(derived, "const total = 1;\n\nexport const doubled = total * 2;\n");
  assert.equal(run(["add", "--file", derived, "--lines", "3", "--kind", "unsure", "--why", "곱하는 값이 맞는지 모름"]).status, 0);
  assert.match(run(["list"]).stdout, /  조각 밖에서 온 이름:\n     1  const total = 1;\n  조각:\n\+?\s+3  export const doubled = total \* 2;/);

  assert.match(run(["stats"]).stdout, /훅이 되돌림 1\n\s+되돌린 뒤 남김 1 \/ 되돌려도 안 남김 0/);

  // 훅이 읽을 수 없는 입력을 받아도 턴을 막지 않는다.
  assert.deepEqual([run(["stop-hook"], "{깨진 입력").status, run(["stop-hook"], "{깨진 입력").stdout], [0, ""]);
});

test("기록 명령은 잘못된 인자를 종료 코드 2로 거절하고 아무것도 남기지 않는다", (t) => {
  const root = temporaryRoot(t);
  const data = join(root, "data");
  const file = sourceFile(root, 30);
  const env = { ...process.env, AGENT_WORKSPACE_DIR: data };
  const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", cwd: root, env });

  for (const args of [
    [],
    ["unknown"],
    ["add", "--file", file, "--lines", "1-21", "--kind", "unsure", "--why", "너무 김"],
    ["add", "--file", file, "--lines", "1-3", "--kind", "unsure", "--why", "이유", "--extra", "x"],
    ["add", "--file", file, "--lines"],
    ["skip"],
    ["list", "--limit", "0"],
  ]) {
    const result = run(args);
    assert.equal(result.status, 2, `${args.join(" ")}: ${result.stderr}`);
  }
  assert.equal(existsSync(join(data, "notes.jsonl")), false);

  assert.equal(run(["skip", "--why", "변수 이름만 바꿈"]).status, 0);
  assert.match(run(["list"]).stdout, /\[건너뜀\]  변수 이름만 바꿈/);
});

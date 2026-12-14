import test from "node:test";
import assert from "node:assert/strict";
import { highlight } from "../src/syntax.ts";

const kinds = (text, file) =>
  highlight(text, file)
    .filter((token) => token.kind !== "plain")
    .map((token) => `${token.kind}:${token.text}`);

test("나눈 조각을 이으면 원래 줄이 된다", () => {
  const lines = [
    '    else if (!view) view = beginView(noteId, crypto.randomUUID(), new Date().toISOString());',
    "  // 되돌린 뒤 다시 멈출 때까지 걸린 시간.",
    'const url = "http://example.test/a"; /* 끝 */ return 0x1f;',
    "",
    "   ",
  ];
  for (const line of lines) {
    assert.equal(
      highlight(line, "a.ts")
        .map((token) => token.text)
        .join(""),
      line,
    );
  }
});

test("키워드, 숫자, 문자열, 주석을 가른다", () => {
  assert.deepEqual(kinds('const limit = 20; // 한 곳은 "20줄" 이하', "scripts/a.mjs"), [
    "keyword:const",
    "number:20",
    'comment:// 한 곳은 "20줄" 이하',
  ]);
});

test("문자열 안의 주석 글자는 주석이 아니다", () => {
  assert.deepEqual(kinds('const url = "http://example.test"; // 주소', "a.ts"), [
    "keyword:const",
    'string:"http://example.test"',
    "comment:// 주소",
  ]);
  assert.deepEqual(kinds('path = "#top"  # 맨 위', "a.py"), ['string:"#top"', "comment:# 맨 위"]);
});

test("이름으로 쓰인 낱말은 키워드로 칠하지 않는다", () => {
  assert.deepEqual(kinds('if (row.type === "gap") return;', "a.ts"), ["keyword:if", 'string:"gap"', "keyword:return"]);
  assert.deepEqual(kinds('rows.push({ type: "gap" });', "a.ts"), ["call:push", 'string:"gap"']);
  assert.deepEqual(kinds("if (config.default) seen.delete(id);", "a.ts"), ["keyword:if", "call:delete"]);
  assert.deepEqual(kinds('import { type View } from "./reading.ts";', "a.ts"), [
    "keyword:import",
    "keyword:type",
    "type:View",
    "keyword:from",
    'string:"./reading.ts"',
  ]);
});

test("부르는 이름과 타입 이름을 가른다", () => {
  assert.deepEqual(kinds("const timer = setInterval(step, tickMs);", "a.ts"), ["keyword:const", "call:setInterval"]);
  assert.deepEqual(kinds("const at = new Date();", "a.ts"), ["keyword:const", "keyword:new", "type:Date"]);
  assert.deepEqual(kinds("const MAX_LINES = 20;", "a.ts"), ["keyword:const", "number:20"]);
});

test("언어마다 주석과 문자열 규칙이 다르다", () => {
  assert.deepEqual(kinds("fn load(dir: &'a Path) -> Result<Vec<Value>, String> { // 읽기", "notes.rs"), [
    "keyword:fn",
    "call:load",
    "type:Path",
    "type:Result",
    "type:Vec",
    "type:Value",
    "type:String",
    "comment:// 읽기",
  ]);
  assert.deepEqual(kinds("count=$# # 인자 수", "run.sh"), ["comment:# 인자 수"]);
  assert.deepEqual(kinds("  color: #fff; /* 흰색 */", "style.css"), ["comment:/* 흰색 */"]);
  assert.deepEqual(kinds("   * 주석 블록의 이어지는 줄", "a.ts"), ["comment:   * 주석 블록의 이어지는 줄"]);
});

test("모르는 확장자는 나누지 않는다", () => {
  assert.deepEqual(highlight("const x = 1; // 메모", "notes.md"), [{ kind: "plain", text: "const x = 1; // 메모" }]);
});

test("선언을 볼 수 있는 이름은 호출과 변수에서만 찾고 원문을 보존한다", () => {
  const code = 'const x = shellSources(key, obj.key, {key: "key"}); // shellSources';
  const tokens = highlight(code, "demo.mjs", true);
  assert.deepEqual(tokens.filter((token) => token.reference).map((token) => token.text), ["x", "shellSources", "key", "obj"]);
  assert.equal(tokens.map((token) => token.text).join(""), code);
});

test("저장한 선언 목록 없이도 본문과 정의 안에서 이름을 고른다", () => {
  const code = 'const answer = turnDir(key) ?? readCached("key"); // answer';
  const tokens = highlight(code, "demo.ts", true);
  assert.deepEqual(tokens.filter((token) => token.reference).map((token) => token.text),
    ["answer", "turnDir", "key", "readCached"]);
  assert.equal(tokens.map((token) => token.text).join(""), code);
});

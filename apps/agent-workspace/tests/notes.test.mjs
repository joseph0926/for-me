import test from "node:test";
import assert from "node:assert/strict";
import { askText, codeRows, historyGroups, kindLabel, nameParts, parseNote, parseNotes, timeLabel } from "../src/notes.ts";

// 기록 명령(scripts/reading-notes.mjs)이 남기는 모양 그대로다.
const recorded = {
  type: "note",
  id: "3f0c2a52-6f0e-4b0e-9a55-0d9f3b1c7e21",
  at: "2026-12-13T05:12:40.000Z",
  sessionId: "s",
  repo: "/Users/me/dev/p/for-me",
  file: "scripts/reading-notes.mjs",
  startLine: 10,
  endLine: 12,
  kind: "unsure",
  why: "되돌린 턴을 다시 세지 않는지 확인하지 못했다",
  code: ["const a = outcome;", "", "return a;"],
  changedLines: [10, 12],
  outside: [
    { line: 3, names: ["outcome"], text: "const outcome = judge();" },
    { line: 14, names: ["later"], text: "function later() {}" },
  ],
};

test("기록 명령이 남긴 읽을거리를 그대로 읽고, 선언 줄이 없던 때의 읽을거리도 읽는다", () => {
  const note = parseNote(recorded);
  assert.equal(note.file, "scripts/reading-notes.mjs");
  assert.deepEqual(note.changedLines, [10, 12]);
  assert.equal(note.outside.length, 2);

  const { outside, ...older } = recorded;
  assert.deepEqual(parseNote(older).outside, []);
  assert.equal(parseNote({ ...recorded, changedLines: null }).changedLines, null);
});

test("모양이 어긋난 읽을거리는 버리고 나머지는 새것부터 보여 준다", () => {
  const second = { ...recorded, id: "b", at: "2026-12-13T06:00:00.000Z" };
  const values = [
    recorded,
    null,
    "note",
    { ...recorded, id: "" },
    { ...recorded, id: "no-code", code: "const a = 1;" },
    { ...recorded, id: "short", code: ["한 줄뿐"] },
    { ...recorded, id: "zero", startLine: 0, endLine: 2 },
    { ...recorded, id: "no-why", why: undefined },
    second,
    { ...second, why: "같은 ID가 다시 나온 줄" },
  ];
  const notes = parseNotes(values);
  assert.deepEqual(notes.map((note) => note.id), ["b", recorded.id]);
  assert.equal(notes[0].why, recorded.why);
  assert.deepEqual(parseNotes({ notes: values }), []);
});

test("선언 줄 하나가 깨져도 조각과 나머지 선언 줄은 남긴다", () => {
  const note = parseNote({ ...recorded, outside: [{ line: 3, names: "outcome", text: "x" }, recorded.outside[1], 7] });
  assert.deepEqual(note.outside, [recorded.outside[1]]);
});

test("조각 밖 선언 줄을 줄 번호 자리에 끼우고 건너뛴 자리를 표시한다", () => {
  const rows = codeRows(parseNote(recorded));
  assert.deepEqual(
    rows.map((row) => (row.type === "gap" ? `gap:${row.hiddenLines}` : `${row.type}:${row.line}`)),
    ["outside:3", "gap:6", "code:10", "code:11", "code:12", "gap:1", "outside:14"],
  );
  assert.deepEqual(rows.filter((row) => row.type === "code").map((row) => row.changed), [true, false, true]);
  assert.equal(rows[0].text, "const outcome = judge();");
});

test("조각에 바로 붙은 선언 줄 사이에는 건너뜀 표시가 없고, 조각 안을 가리키는 선언 줄은 뺀다", () => {
  const note = parseNote({
    ...recorded,
    outside: [
      { line: 9, names: ["a"], text: "let a;" },
      { line: 11, names: ["b"], text: "조각 안" },
      { line: 13, names: ["c"], text: "let c;" },
    ],
  });
  assert.deepEqual(
    codeRows(note).map((row) => (row.type === "gap" ? "gap" : `${row.type}:${row.line}`)),
    ["outside:9", "code:10", "code:11", "code:12", "outside:13"],
  );
});

test("비교하지 못한 읽을거리는 바뀐 줄 표시가 없다", () => {
  const rows = codeRows(parseNote({ ...recorded, changedLines: null, outside: [] }));
  assert.deepEqual(rows.map((row) => row.changed), [false, false, false]);
});

test("선언 줄에서 조각이 쓰는 이름만 떼어 낸다", () => {
  assert.deepEqual(nameParts("const outcome = judgeStop({ outcome, outcomes });", ["outcome"]), [
    { text: "const ", name: false },
    { text: "outcome", name: true },
    { text: " = judgeStop({ ", name: false },
    { text: "outcome", name: true },
    { text: ", outcomes });", name: false },
  ]);
  assert.deepEqual(nameParts("let $el = el;", ["$el"]), [
    { text: "let ", name: false },
    { text: "$el", name: true },
    { text: " = el;", name: false },
  ]);
  assert.deepEqual(nameParts("plain", []), [{ text: "plain", name: false }]);
});

test("묻기 버튼은 파일과 줄 범위를 복사한다", () => {
  assert.equal(askText(parseNote(recorded)), "scripts/reading-notes.mjs:10-12");
});

test("종류는 기록 명령과 같은 말로 보여 주고 모르는 종류는 그대로 둔다", () => {
  assert.equal(kindLabel("unsure"), "가장 자신 없는 곳");
  assert.equal(kindLabel("design"), "설계가 갈린 곳");
  assert.equal(kindLabel("wrong"), "결과가 틀렸다고 한 곳");
  assert.equal(kindLabel("later"), "later");
});

test("오늘 것은 시각만, 지난 것은 날짜를 붙여 보여 준다", () => {
  const now = new Date(2026, 11, 13, 15, 0);
  assert.equal(timeLabel(new Date(2026, 11, 13, 9, 5).toISOString(), now), "09:05");
  assert.equal(timeLabel(new Date(2026, 11, 12, 23, 59).toISOString(), now), "12월 12일 23:59");
  assert.equal(timeLabel(new Date(2025, 0, 2, 7, 30).toISOString(), now), "2025년 1월 2일 07:30");
  assert.equal(timeLabel("언젠가", now), "언젠가");
});

test("자정을 넘은 목록을 현지 날짜로 나누고 시각이 어긋난 기록도 도착 순서대로 둔다", () => {
  const times = ["2026-01-01T00:05", "2026-01-01T00:01", "2025-12-31T23:59", "2026-01-01T00:00", "미상"];
  const notes = times.map((at, i) => ({ ...parseNote(recorded), at, id: String(i) }));
  const groups = historyGroups(notes, new Date(2026, 0, 1));
  assert.deepEqual(groups.map(group => group.day), ["1월 1일", "2025년 12월 31일", "1월 1일", "날짜 미상"]);
  assert.deepEqual(groups.flatMap(group => group.entries.map(({ note, time }) => [note.id, time])), [
    ["0", "00:05"], ["1", "00:01"], ["2", "23:59"], ["3", "00:00"], ["4", "미상"],
  ]);
});

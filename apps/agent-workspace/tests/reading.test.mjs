import test from "node:test";
import assert from "node:assert/strict";
import { advance, beginView, maxStepMs, report, reportDue, reportEveryMs } from "../src/reading.ts";

const begin = (nowMs = 1_000) => beginView("note-1", "view-1", "2026-12-13T05:00:00.000Z", nowMs);

test("보이는 동안 흐른 시간을 더한다", () => {
  let view = begin(1_000);
  view = advance(view, 2_000);
  view = advance(view, 3_000.4);
  assert.equal(Math.round(view.visibleMs), 2_000);
});

test("잠들었다 깨어 벌어진 간격과 거꾸로 간 시계는 본 시간으로 세지 않는다", () => {
  let view = advance(begin(1_000), 2_000);
  view = advance(view, 2_000 + 8 * 60 * 60 * 1000);
  assert.equal(view.visibleMs, 1_000 + maxStepMs);
  view = advance(view, 5);
  assert.equal(view.visibleMs, 1_000 + maxStepMs);
  view = advance(view, 505);
  assert.equal(view.visibleMs, 1_500 + maxStepMs);
});

test("10초를 더 볼 때마다 기록할 때가 된다", () => {
  let view = begin(0);
  for (let now = 1_000; now < reportEveryMs; now += 1_000) {
    view = advance(view, now);
    assert.equal(reportDue(view), false, `${now}ms`);
  }
  view = advance(view, reportEveryMs);
  assert.equal(reportDue(view), true);

  view = report(view, "t").view;
  assert.equal(reportDue(view), false);
  for (let now = reportEveryMs + 1_000; now <= 2 * reportEveryMs; now += 1_000) view = advance(view, now);
  assert.equal(reportDue(view), true);
});

test("기록 한 줄에는 어느 읽을거리를 언제부터 얼마나 봤는지가 담긴다", () => {
  const view = advance(begin(0), 1_234.6);
  const { record } = report(view, "2026-12-13T05:00:01.235Z");
  assert.deepEqual(record, {
    viewId: "view-1",
    noteId: "note-1",
    startedAt: "2026-12-13T05:00:00.000Z",
    at: "2026-12-13T05:00:01.235Z",
    visibleMs: 1_235,
  });
});

test("지난 기록 뒤로 더 본 것이 없으면 다시 남기지 않는다", () => {
  const first = report(advance(begin(0), 400), "t1");
  assert.equal(first.record.visibleMs, 400);
  assert.equal(report(first.view, "t2").record, null);
  const later = report(advance(first.view, 900), "t3");
  assert.equal(later.record.visibleMs, 900);
  assert.equal(later.record.viewId, "view-1");
});

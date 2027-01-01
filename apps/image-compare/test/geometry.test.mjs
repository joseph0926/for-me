import { test } from "node:test";
import assert from "node:assert/strict";
import { navigate, resolveCamera, touches, world } from "../src/drawing.ts";
import { defaults, embed, maxBytes, readProject, validImage } from "../src/project.ts";

const size = { w: 1254, h: 1254 };
const box = { w: 1060, h: 780 };
test("확대 전후 커서 아래의 원본 좌표와 두 배율 경계", () => {
  const camera = resolveCamera(defaults(true), size, box);
  const screen = { x: 490, y: 320 };
  const anchor = world(screen, camera, box);
  const after = navigate(8, anchor, screen, size, box);
  assert.deepEqual(world(screen, after, box), anchor);
  assert.equal(navigate(90, anchor, screen, size, box).scale, 16);
  assert.equal(navigate(0, anchor, screen, size, box).scale, 780 / 1254);
  const limit = navigate(1, anchor, { x: -5000, y: 5000 }, size, box);
  assert.equal(limit.cx, 1254);
  assert.equal(limit.cy, 0);
});

test("선과 점의 굵기, 화살촉과 부분 지우개 구분", () => {
  const pen = {
    kind: "pen",
    width: 4,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
  };
  assert.ok(touches(pen, { x: 20, y: 5 }, 3));
  assert.ok(!touches(pen, { x: 20, y: 5.1 }, 3));
  assert.ok(touches({ ...pen, points: [pen.points[0]] }, { x: 0, y: 2 }, 0));
  assert.ok(touches({ ...pen, kind: "arrow" }, { x: 85, y: 9 }, 1));
  assert.ok(!touches({ ...pen, kind: "erase" }, { x: 20, y: 0 }, 20));
});
test("편집본의 메모는 스크립트나 치환 문법으로 해석되지 않는다", () => {
  const note = "</script><script>alert(1)</script>$&";
  const project = readProject({ settings: { note } });
  const html = embed('<script type="application/json" id="project">{}</script>', project);
  assert.equal(JSON.parse(html.match(/>([^<]+)</)[1]).settings.note, note);
  assert.throws(() => readProject({ settings: { note: "글".repeat(301) } }));
  assert.equal(readProject({ settings: { note: "글".repeat(300) } }).settings.note.length, 300);
  assert.throws(() => readProject({ settings: { strokes: [{ kind: "erase", points: [] }] } }));
  assert.throws(() => readProject({ pictures: { ref: "javascript:bad" } }));
  assert.throws(() => readProject({ settings: { source: "constructor" } }));
});
test("이미지 용량 상한과 초과, 형식 거절 뒤 원래 정보 유지", () => {
  const uri = (n) => "data:image/png;base64," + Buffer.alloc(n).toString("base64");
  const original = readProject({ pictures: { ref: uri(20) } });
  assert.equal(validImage(uri(maxBytes)), true);
  assert.equal(validImage(uri(maxBytes + 1)), false);
  assert.equal(validImage("data:image/svg+xml;base64,QQ=="), false);
  assert.deepEqual(readProject(original), original);
});

import assert from "node:assert/strict";
import test from "node:test";
import { mediaFullscreen } from "./fullscreen.ts";

function fixture(platform = "mac", overrides = {}) {
  const windowChanges = [];
  const shown = [];
  const errors = [];
  const controls = mediaFullscreen({
    isFullscreen: async () => false,
    setSimpleFullscreen: async (enabled) => { windowChanges.push(enabled); },
    ...overrides,
  }, platform, active => shown.push(active), message => errors.push(message));
  const press = (key, modifiers = {}) => {
    let consumed = false;
    controls.onKey({
      key, metaKey: false, ctrlKey: false, ...modifiers,
      preventDefault() {},
      stopImmediatePropagation() { consumed = true; },
    });
    return consumed;
  };
  return { ...controls, windowChanges, shown, errors, press };
}

for (const [platform, modifier] of [["mac", "metaKey"], ["windows", "ctrlKey"]]) {
  test(`${platform} 전체 화면 단축키는 즐겨찾기와 구분하고 첫 Esc만 처리한다`, async () => {
    const f = fixture(platform);
    assert.equal(f.press("f"), false);
    assert.equal(f.press("Enter"), false);
    assert.equal(f.press("Enter", { [modifier]: true, isComposing: true }), false);
    assert.equal(f.press("Enter", { [modifier]: true }), true);
    await new Promise(resolve => setImmediate(resolve));
    f.press("F11", { repeat: true });
    assert.deepEqual(f.shown, [true]);
    assert.equal(f.press("Escape"), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.press("Escape"), false);
    assert.equal(f.press("F11"), true);
    await new Promise(resolve => setImmediate(resolve));
    await f.exit();
    assert.deepEqual(f.windowChanges, [true, false, true, false]);
  });
}

test("사용자가 전체 화면으로 열어 둔 앱 창은 그대로 유지한다", async () => {
  const f = fixture("mac", { isFullscreen: async () => true });
  await f.toggle();
  await f.exit();
  assert.deepEqual(f.shown, [true, false]);
  assert.deepEqual(f.windowChanges, []);
});

test("창이 커지는 중에 크게 보기를 닫으면 원래 크기로 복구한다", async () => {
  const pending = Promise.withResolvers();
  const changes = [];
  const f = fixture("mac", { setSimpleFullscreen: enabled => {
    changes.push(enabled);
    if (enabled) return pending.promise;
  } });
  const entering = f.toggle();
  await Promise.resolve();
  void f.exit();
  pending.resolve();
  await entering;
  assert.deepEqual(changes, [true, false]);
  assert.equal(f.shown.at(-1), false);
});

test("창 변경이 거절되면 현재 상태를 유지하고 다시 시도할 수 있다", async () => {
  let fail = true;
  const f = fixture("windows", { setSimpleFullscreen: async () => {
    if (fail) throw Error("거절");
  } });
  await f.toggle();
  assert.deepEqual(f.shown, []);
  fail = false;
  await f.toggle();
  fail = true;
  await f.exit();
  assert.deepEqual(f.shown, [true]);
  assert.deepEqual(f.errors, ["전체 화면을 열 수 없습니다", "전체 화면을 종료할 수 없습니다"]);
  fail = false;
  await f.exit();
  assert.deepEqual(f.shown, [true, false]);
});

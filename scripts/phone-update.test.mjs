import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { seal, unseal } from "./phone-keys.mjs";
import { macCommand } from "./phone-setup.mjs";
import {
  checkCandidate, grants, installChecked, main, parseSigner, preservation, selectApps, selectPhone,
} from "./phone-update.mjs";

test("금연은 장면과 같은 키로 관리하고 금연만 선택할 수 있다", () => {
  const all = selectApps([], () => true);
  const [quit] = selectApps(["quit-smoking"], () => true);
  assert.equal(quit?.packageId, "io.github.joseph0926.quitsmoking");
  assert.deepEqual(all.filter(app => app.product.id === "quit-smoking"), [quit]);
  assert.equal(quit.group, all.find(app => app.product.id === "video").group);
  assert.match(quit.group.label, /금연/);
  assert.equal(quit.build.path, "app/build/outputs/apk/debug");
});

test("인지 측정실은 영어와 같은 서명으로 개인용 APK만 업데이트한다", () => {
  const [app] = selectApps(["cognition"]);
  assert.equal(app.packageId, "kr.gyeol.lab");
  assert.equal(app.group, selectApps(["english"])[0].group);
  assert.match(app.group.label, /인지 측정실/);
  assert.equal(app.build.path, "app/build/outputs/apk/personal");
  assert.ok(app.product.sources.includes("../web"));
  const installed = selectApps([], path => path.endsWith("android"));
  assert.ok(installed.includes(app));
  assert.ok(!installed.some(a => a.product.id === "quit-smoking"));
});

test("별도 저장소가 없어도 기존 네 앱은 일괄 업데이트 대상에 남는다", () => {
  const ids = selectApps([], () => false).map(app => app.product.id);
  assert.deepEqual(ids.sort(), ["english", "gallery", "music", "video"]);
});

test("장면, 갤러리, 음악, 영어는 폰에 릴리스 APK를 설치한다", () => {
  for (const id of ["video", "gallery", "music", "english"]) {
    assert.equal(selectApps([id])[0].build.path, "android/build/outputs/apk/release", id);
  }
});

test("실제 폰 한 대를 고르고 연결이 모호하거나 허용되지 않았을 때 막는다", () => {
  const line = "List of devices attached\nemulator-5554\tdevice\n";
  assert.equal(selectPhone(line + "phone\tdevice\r\n"), "phone");
  for (const devices of ["", "a offline", "a unauthorized", "a device\nb device", "a device\nb offline"]) {
    assert.throws(() => selectPhone(line + devices));
  }
});

test("허용되지 않은 옵션과 대상이면 기기를 조회하기 전에 멈춘다", async () => {
  await assert.rejects(main(["--install"]));
  await assert.rejects(main(["--apply", "unknown"]));
});

test("서명 하나만 허용한다", () => {
  const digest = "a".repeat(64);
  const line = "V2 Signer: certificate SHA-256 digest: " + digest;
  assert.equal(parseSigner(line + "\n" + line), digest);
  assert.throws(() => parseSigner(""));
  assert.throws(() => parseSigner(line + "\nSigner #2 certificate SHA-256 digest: " + "b".repeat(64)));
});

const old = { hash: "old", version: "1.0", code: 100, fingerprint: "a", pkg: "dev.test" };
const next = { ...old, hash: "new", version: "1.1", code: 101 };

test("기존 설치본과 키, 앱 이름이 같고 버전이 높아야 한다", () => {
  checkCandidate(old, next, "1.1");
  for (const patch of [{ code: 99 }, { code: 100 }, { fingerprint: "b" }, { pkg: "dev.other" }, { version: "2" }]) {
    assert.throws(() => checkCandidate(old, { ...next, ...patch }, "1.1"));
  }
});

const before = {
  versionName: old.version, versionCode: "100", firstInstallTime: ["t"], grants: ["grant"],
  files: { private: "abc" }, permissions: ["media=true"], appops: [],
};
const after = { ...before, versionName: next.version, versionCode: "101" };

test("폰이나 설치본이 바뀌면 설치하지 않는다. 설치 실패 후 재설치하지 않는다", () => {
  let installs = 0;
  const io = {
    capture: () => before, currentHash: () => old.hash, samePhone: () => true,
    install() { installs++; throw Error("거절"); },
  };
  for (const patch of [{ samePhone: () => false }, { currentHash: () => "other" }, { capture: () => after }]) {
    assert.throws(() => installChecked(old, next, { ...io, ...patch }), /중단/);
  }
  assert.equal(installs, 0);
  assert.throws(() => installChecked(old, next, io), /거절/);
  assert.equal(installs, 1);
});

test("설치 후 파일 일치와 데이터 보존을 따로 판정하고 개인 파일 이름은 출력하지 않는다", () => {
  let installed = false;
  const io = {
    capture: () => installed ? after : before, currentHash: () => installed ? next.hash : old.hash,
    samePhone: () => true, install() { installed = true; },
  };
  assert.match(installChecked(old, next, io), /데이터 파일 1개 일치/);
  installed = false;
  assert.throws(() => installChecked(old, next, { ...io, currentHash: () => old.hash }), /예상과 다릅니다/);
  for (const patch of [{ firstInstallTime: ["new"] }, { grants: [] }, { permissions: [] }, { files: {} }]) {
    assert.throws(() => preservation(before, { ...after, ...patch }), error =>
      error.message.includes("변경 감지") && !error.message.includes("private"));
  }
  assert.match(preservation(before, { ...after, files: null, grants: null }), /데이터 파일 미확인, 파일 권한 미확인/);
});

test("다른 앱과 임시 권한을 빼고 영구 권한만 불투명한 값으로 비교한다", () => {
  const contents = "ACTIVITY MANAGER URI PERMISSIONS\n" + ["other", "test", "test"].map((name, i) =>
    "UriPermission{abc content://file/" + i + "}\n  targetPkg=dev." + name + "\n persisted=0x" + (i === 1 ? 0 : 1)).join("\n");
  const read = text => grants(text, "dev.test");
  assert.equal(read(contents).length, 1);
  assert.deepEqual(read(contents), read(contents.replaceAll("abc", "789")));
  assert.notDeepEqual(read(contents), read(contents.replace("file/2", "file/3")));
  assert.equal(read("Permission Denial"), null);
});

test("암호화한 전송 파일은 잘못된 암호, 손상, 짧은 암호를 거절한다", () => {
  const secret = randomBytes(30).toString("hex");
  const stores = [randomBytes(512), randomBytes(512)];
  const bytes = seal(stores, secret);
  assert.deepEqual(unseal(bytes, secret), stores);
  assert.equal(bytes.includes(stores[0]), false);
  assert.throws(() => unseal(bytes, secret + "x"));
  bytes[60] ^= 1;
  assert.throws(() => unseal(bytes, secret));
  assert.throws(() => seal(stores, "short"));
});

test("Mac 바로가기의 실행 경로는 공백과 따옴표를 포함해도 인자 하나로 둔다", () => {
  const command = macCommand("/a b/node", "/team's app/script", "setup");
  assert.ok(command.includes("'/a b/node' '/team'\\''s app/script' 'setup'"));
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { noAndroidDevice } from "./build-status.mjs";
import { compareSnapshots, parseSnapshot, planProduct } from "./build-sync.mjs";

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), "build-sync-")); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

const androidApp = {
  id: "app",
  name: "앱",
  dir: "app",
  builds: [{ label: "디버그 APK", kind: "apk", path: "out/debug" }],
  rebuild: { program: "gradlew", args: ["--no-daemon", ":android:assembleDebug"] },
  installs: [{ kind: "android", packageId: "dev.example", apk: "out/debug" }],
};

const staleApk = { kind: "build", label: "디버그 APK", state: "old", cause: "version", detail: "0.5.3, 소스는 0.6.0" };
const noDevice = { kind: "install", label: "Android 기기", state: "unchecked", detail: noAndroidDevice };

function plan(product, checks, env = {}) {
  const result = { id: product.id, name: product.name, dir: product.dir, version: "0.6.0", checks, note: null };
  return planProduct(product, result, { platform: "win32", avds: [], avd: null, probes: {}, productDir: join(root, product.dir), ...env });
}

test("오래된 APK는 다시 빌드하고, 기기가 없으면 하나뿐인 가상 기기를 켜서 맞춘다", () => {
  const result = plan(androidApp, [staleApk, noDevice], { avds: ["Medium_Phone_API_37.0"] });
  assert.deepEqual(result.steps.map((step) => step.type), ["build", "android"]);
  assert.equal(result.steps[1].boot, "Medium_Phone_API_37.0");
  assert.deepEqual(result.steps[1].serials, []);
  assert.ok(result.skipped.some((text) => text.includes("릴리스 APK")));
});

test("빌드가 최신이면 기기가 없어도 가상 기기를 켜지 않는다", () => {
  const ok = { ...staleApk, state: "ok", cause: undefined, detail: "0.6.0" };
  const result = plan(androidApp, [ok, noDevice], { avds: ["Medium_Phone_API_37.0"] });
  assert.equal(result.issues.length, 0);
  assert.deepEqual(result.steps, []);

  // 빌드 밖의 어긋남(의존성)만 있을 때도 설치본은 바뀌지 않으므로 가상 기기를 켜지 않는다.
  const deps = { kind: "deps", label: "의존성", state: "old", cause: "lockfile", detail: "lockfile이 바뀜" };
  const withDeps = { ...androidApp, depsInstall: { program: "pnpm", args: ["install"] } };
  const depsOnly = plan(withDeps, [ok, noDevice, deps], { avds: ["Medium_Phone_API_37.0"] });
  assert.deepEqual(depsOnly.steps.map((step) => step.type), ["deps"]);
});

test("가상 기기가 없거나 여러 개인데 고르지 않았으면 켜지 않고 이유를 남긴다", () => {
  const none = plan(androidApp, [staleApk, noDevice]);
  assert.deepEqual(none.steps.map((step) => step.type), ["build"]);
  assert.ok(none.skipped.some((text) => text.includes("가상 기기가 없어")));

  const many = plan(androidApp, [staleApk, noDevice], { avds: ["A", "B"] });
  assert.deepEqual(many.steps.map((step) => step.type), ["build"]);
  assert.ok(many.skipped.some((text) => text.includes("--avd")));

  const chosen = plan(androidApp, [staleApk, noDevice], { avds: ["A", "B"], avd: "B" });
  assert.equal(chosen.steps[1].boot, "B");
});

test("버전이 다른 기기에만 설치하고, 앱이 없는 기기에는 새로 설치하지 않는다", () => {
  const checks = [
    { kind: "install", label: "기기 emulator-5554", serial: "emulator-5554", state: "old", cause: "version", detail: "0.5.3, 소스는 0.6.0" },
    { kind: "install", label: "기기 R3CX", serial: "R3CX", state: "missing", detail: "dev.example 설치 안 됨" },
    { kind: "install", label: "기기 R9", serial: "R9", state: "ok", detail: "0.6.0" },
  ];
  const result = plan(androidApp, checks);
  assert.deepEqual(result.steps.map((step) => step.type), ["android"]);
  assert.deepEqual(result.steps[0].serials, ["emulator-5554"]);
  assert.equal(result.steps[0].boot, null);
  assert.ok(result.skipped.some((text) => text.startsWith("R3CX")));
});

test("맞추는 명령이 표에 없는 제품은 README를 따르도록 안내만 한다", () => {
  const web = { id: "web", name: "웹", dir: "../web", builds: [], pnpm: ["."] };
  const checks = [
    { kind: "build", label: "갤러리", state: "missing", detail: "dist에 산출물 없음" },
    { kind: "deps", label: "의존성", state: "old", cause: "lockfile", detail: "lockfile이 바뀜" },
  ];
  const result = plan(web, checks);
  assert.deepEqual(result.steps, []);
  assert.deepEqual(result.manual, ["의존성: ../web/README.md의 설치 명령을 따릅니다", "빌드: ../web/README.md의 빌드 명령을 따릅니다"]);
});

test("Windows 설치본은 복사나 설치 파일 실행을 직접 할 일로 안내한다", () => {
  mkdirSync(join(root, "note", "nsis"), { recursive: true });
  writeFileSync(join(root, "note", "nsis", "Note_0.7.1_x64-setup.exe"), "installer");
  const stale = { kind: "install", label: "Windows 설치본", state: "old", cause: "version", detail: "0.7.0, 소스는 0.7.1" };
  const copy = plan(
    { id: "gif", name: "gif", dir: "gif", installs: [{ kind: "exe", label: "Windows 설치본", path: "%LOCALAPPDATA%/Programs/gif/gif.exe", sameAs: "target/gif.exe", via: "copy" }] },
    [stale],
  );
  assert.deepEqual(copy.steps, []);
  assert.match(copy.manual[0], /Git Bash에서 cp ".*\/gif\/target\/gif\.exe" "\$LOCALAPPDATA\/Programs\/gif\/gif\.exe"/);

  const installer = plan(
    {
      id: "note",
      name: "Note",
      dir: "note",
      builds: [{ label: "설치 파일", kind: "nsis", path: "nsis" }],
      installs: [{ kind: "exe", label: "Windows 설치본", path: "%LOCALAPPDATA%/Note/note.exe", sameAs: "note.exe", via: "installer" }],
    },
    [stale],
  );
  assert.match(installer.manual[0], /파일 탐색기에서 .*Note_0\.7\.1_x64-setup\.exe를 직접 실행/);
});

// 업데이트 설치 전후의 기기 출력. dumpsys는 사용자마다 권한과 최초 설치 시각을 낸다.
function deviceOutput({ version = "0.5.3", code = "503", first = "2026-11-29 02:47:51", granted = "false", op = "allow", files }) {
  return {
    dumpsys: [
      `    versionCode=${code} minSdk=34 targetSdk=36`,
      `    versionName=${version}`,
      "    lastUpdateTime=2026-12-10 08:56:00",
      "    install permissions:",
      "      android.permission.INTERNET: granted=true",
      "    User 0: ceDataInode=123 installed=true",
      `      firstInstallTime=${first}`,
      "      runtime permissions:",
      `        android.permission.READ_MEDIA_IMAGES: granted=${granted}, flags=[ USER_SENSITIVE_WHEN_GRANTED ]`,
    ].join("\n"),
    appops: `MANAGE_MEDIA: ${op}; time=+5m3s ago\n`,
    files,
  };
}

const dataFiles = [
  "754cb340e70c246e9434a2250600a744  ./databases/albums.db",
  "8b951f553ed75a845e8ecb89cebce709  ./shared_prefs/media_access.xml",
].join("\n");

test("업데이트로 버전과 갱신 시각만 바뀌면 보존으로 판정한다", () => {
  const before = parseSnapshot(deviceOutput({ files: dataFiles }));
  const after = parseSnapshot(deviceOutput({ version: "0.6.0", code: "600", files: dataFiles }));
  assert.equal(after.versionName, "0.6.0");
  assert.deepEqual(Object.keys(before.files), ["databases/albums.db", "shared_prefs/media_access.xml"]);
  assert.deepEqual(compareSnapshots(before, after), { changed: [], added: [], unverified: [] });
});

test("앱 데이터 파일, 권한, 특수 권한, 최초 설치 시각이 달라지면 보존 실패로 알린다", () => {
  const before = parseSnapshot(deviceOutput({ files: dataFiles }));
  const changedFile = dataFiles.replace("754cb340", "00000000");
  const after = parseSnapshot(deviceOutput({ first: "2026-12-10 08:56:00", granted: "true", op: "default", files: changedFile }));
  const { changed } = compareSnapshots(before, after);
  assert.equal(changed.length, 4);
  assert.ok(changed.some((text) => text.startsWith("최초 설치 시각")));
  assert.ok(changed.some((text) => text.includes("READ_MEDIA_IMAGES=false") && text.includes("READ_MEDIA_IMAGES=true")));
  assert.ok(changed.some((text) => text.includes("MANAGE_MEDIA=allow")));
  assert.ok(changed.includes("파일 databases/albums.db: 내용이 바뀜"));
});

test("사라진 파일은 보존 실패, 새로 생긴 파일은 따로 알리고, 읽지 못한 파일은 미확인이다", () => {
  const before = parseSnapshot(deviceOutput({ files: dataFiles }));
  const after = parseSnapshot(deviceOutput({ files: "754cb340e70c246e9434a2250600a744  ./databases/albums.db\nabcdefabcdefabcdefabcdefabcdefab  ./files/profileInstalled" }));
  assert.deepEqual(compareSnapshots(before, after), {
    changed: ["파일 shared_prefs/media_access.xml: 사라짐"],
    added: ["파일 files/profileInstalled"],
    unverified: [],
  });
  const unreadable = compareSnapshots(before, parseSnapshot(deviceOutput({ files: null })));
  assert.deepEqual(unreadable.changed, []);
  assert.equal(unreadable.unverified.length, 1);
});

test("알 수 없는 인자와 제품은 아무것도 점검하지 않고 종료 코드 2로 끝난다", () => {
  for (const args of [["--bogus"], ["no-such-product"]]) {
    const result = spawnSync(process.execPath, [join(import.meta.dirname, "build-sync.mjs"), ...args], { encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /사용법/);
  }
});

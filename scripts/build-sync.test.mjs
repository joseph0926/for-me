import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { noAndroidDevice, sha256 } from "./build-status.mjs";
import { applyMacApp, compareSnapshots, parseSnapshot, planProduct } from "./build-sync.mjs";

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

test("설치 파일이 오래됐으면 옛 파일을 안내하지 않고, 빌드 뒤 다시 세운 계획은 새 설치 파일을 안내한다", () => {
  const dir = join(root, "note", "nsis");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "Note_0.7.0_x64-setup.exe"), "old installer");
  utimesSync(join(dir, "Note_0.7.0_x64-setup.exe"), new Date("2026-12-01"), new Date("2026-12-01"));
  const note = {
    id: "note",
    name: "Note",
    dir: "note",
    builds: [{ label: "설치 파일", kind: "nsis", path: "nsis" }],
    rebuild: { program: "pnpm", args: ["tauri", "build"] },
    installs: [{ kind: "exe", label: "Windows 설치본", path: "%LOCALAPPDATA%/Note/note.exe", sameAs: "note.exe", via: "installer" }],
  };
  const staleInstall = { kind: "install", label: "Windows 설치본", state: "old", cause: "version", detail: "0.7.0, 소스는 0.7.1" };
  const staleInstaller = { kind: "build", label: "설치 파일", state: "old", cause: "version", detail: "0.7.0, 소스는 0.7.1" };

  const before = plan(note, [staleInstaller, staleInstall]);
  assert.equal(before.steps[0].type, "build");
  assert.doesNotMatch(before.manual[0], /Note_0\.7\.0/);
  assert.match(before.manual[0], /note의 설치 파일\(빌드 뒤 생김\)/);

  // 빌드가 새 설치 파일을 만들어도 옛 파일은 폴더에 남는다.
  writeFileSync(join(dir, "Note_0.7.1_x64-setup.exe"), "new installer");
  const after = plan(note, [{ kind: "build", label: "설치 파일", state: "ok", detail: "0.7.1" }, staleInstall]);
  assert.deepEqual(after.steps, []);
  assert.match(after.manual[0], /파일 탐색기에서 .*Note_0\.7\.1_x64-setup\.exe를 직접 실행/);
});

function macApp(dir = "mac") {
  return {
    id: "mac",
    name: "Mac 앱",
    dir,
    builds: [{ label: "릴리스 앱", kind: "app", path: "out/App.app" }],
    rebuild: { program: "bash", args: ["build.sh"] },
    installs: [{
      kind: "app",
      label: "Mac 설치본",
      path: join(root, "Applications/App.app"),
      bundleId: "dev.example",
      sameAs: "out/App.app",
      via: "replace",
      data: [join(root, "Library/dev.example")],
    }],
  };
}

test("백업 후 바꾸는 Mac 앱은 버전이 다르거나 다시 빌드하면 설치 단계를 넣고, 설치되지 않았으면 새로 설치하지 않는다", () => {
  const staleApp = { kind: "build", label: "릴리스 앱", state: "old", cause: "version", detail: "0.5.0, 소스는 0.6.0" };
  const stale = { kind: "install", label: "Mac 설치본", state: "old", cause: "version", detail: "0.5.0, 소스는 0.6.0" };
  const okInstall = { ...stale, state: "ok", cause: undefined, detail: "0.6.0" };

  assert.deepEqual(plan(macApp(), [staleApp, stale]).steps.map((step) => step.type), ["build", "mac"]);
  // 설치본 버전이 같아도 다시 빌드하면 내용이 달라질 수 있어 설치 단계를 넣는다(적용할 때 번들 내용으로 정한다).
  assert.deepEqual(plan(macApp(), [staleApp, okInstall]).steps.map((step) => step.type), ["build", "mac"]);

  const missing = plan(macApp(), [staleApp, { kind: "install", label: "Mac 설치본", state: "missing", detail: "설치본 없음" }]);
  assert.deepEqual(missing.steps.map((step) => step.type), ["build"]);
  assert.ok(missing.skipped.some((text) => text.includes("새로 설치하지 않습니다")));

  const moved = plan(macApp(), [staleApp, { kind: "install", label: "Mac 설치본", state: "old", cause: "elsewhere", detail: "옛 이름 설치본" }]);
  assert.deepEqual(moved.steps.map((step) => step.type), ["build"]);
  assert.ok(moved.manual.some((text) => text.startsWith("Mac 설치본: 옛 이름 설치본")));

  const duplicate = { kind: "install", label: "앱 검색", state: "old", cause: "duplicate", detail: "설치본 밖에 같은 앱 1개" };
  const withCopy = plan(macApp(), [okInstall, duplicate]);
  assert.deepEqual(withCopy.steps, []);
  assert.ok(withCopy.manual.some((text) => text.startsWith("앱 검색:")));

  // via가 없는 Mac 앱은 지금처럼 사람이 맞춘다.
  const manualApp = { ...macApp(), rebuild: undefined, installs: [{ ...macApp().installs[0], via: undefined }] };
  const manual = plan(manualApp, [stale]);
  assert.deepEqual(manual.steps, []);
  assert.match(manual.manual[0], /macOS 앱 설치본 관리 절차대로/);
});

// 앱 번들을 흉내 낸다. Info.plist 대신 appInfo가 읽는 info.json을 둔다.
function writeApp(path, { version, executable, extra = {} }) {
  const files = { "Contents/info.json": JSON.stringify({ bundleId: "dev.example", version, executable: "app" }), "Contents/MacOS/app": executable, ...extra };
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(path, name)), { recursive: true });
    writeFileSync(join(path, name), content);
  }
}

// 백업, 휴지통, 복사를 임시 폴더 안에서 하는 가짜 운영체제 명령. 무엇을 불렀는지 calls에 남긴다.
function fakeMac({ running = false, archivedSha, afterCopy } = {}) {
  const calls = [];
  const archives = new Map();
  return {
    calls,
    running: () => running,
    verifySignature: () => true,
    archive(appPath, zipPath) {
      calls.push("archive");
      archives.set(zipPath, readFileSync(join(appPath, "Contents/MacOS/app")));
      writeFileSync(zipPath, "zip");
    },
    archivedSha: (zipPath) => archivedSha ?? sha256(archives.get(zipPath)),
    trash(path) {
      calls.push("trash");
      mkdirSync(join(root, "Trash"), { recursive: true });
      renameSync(path, join(root, "Trash", "App.app"));
    },
    copy(from, to) {
      calls.push("copy");
      cpSync(from, to, { recursive: true });
      afterCopy?.();
    },
  };
}

function macContext(mac) {
  const probes = { appInfo: (appPath) => JSON.parse(readFileSync(join(appPath, "Contents/info.json"), "utf8")) };
  return { probes, mac, backupRoot: join(root, "backups") };
}

function prepareMac() {
  writeApp(join(root, "mac/out/App.app"), { version: "0.6.0", executable: "new", extra: { "Contents/Resources/icon": "icon" } });
  writeApp(join(root, "Applications/App.app"), { version: "0.5.0", executable: "old" });
  mkdirSync(join(root, "Library/dev.example"), { recursive: true });
  writeFileSync(join(root, "Library/dev.example/library.json"), "{\"folders\":[]}");
}

function applyMac(mac) {
  const product = macApp();
  const result = { id: product.id, name: product.name, dir: product.dir, version: "0.6.0", checks: [], note: null };
  return applyMacApp({ type: "mac", install: product.installs[0] }, { product, result }, join(root, "mac"), macContext(mac));
}

test("Mac 앱은 기존 앱을 백업하고 휴지통으로 옮긴 뒤 바꾸고, 앱 데이터가 그대로면 보존으로 판정한다", () => {
  prepareMac();
  const mac = fakeMac();
  const result = applyMac(mac);
  assert.equal(result.ok, true, result.report.join("\n"));
  assert.deepEqual(mac.calls, ["archive", "trash", "copy"]);
  assert.equal(readFileSync(join(root, "Applications/App.app/Contents/MacOS/app"), "utf8"), "new");
  assert.equal(readFileSync(join(root, "Trash/App.app/Contents/MacOS/app"), "utf8"), "old");
  assert.ok(existsSync(join(root, "backups/mac", `App-0.5.0-${sha256("old").slice(0, 8)}.zip`)));
  assert.ok(result.report.some((line) => line.includes("0.5.0 → 0.6.0")));
  assert.ok(result.report.some((line) => line.includes("보존: 앱 데이터 파일 1개")));

  // 다시 실행하면 번들 내용이 같아 아무것도 하지 않는다.
  const again = fakeMac();
  assert.equal(applyMac(again).ok, true);
  assert.deepEqual(again.calls, []);
});

test("Mac 앱이 실행 중이거나 백업이 설치본과 다르면 설치본을 그대로 둔다", () => {
  prepareMac();
  const running = fakeMac({ running: true });
  const busy = applyMac(running);
  assert.equal(busy.ok, false);
  assert.match(busy.report.at(-1), /실행 중이라 바꾸지 않음/);
  assert.deepEqual(running.calls, []);

  const badBackup = fakeMac({ archivedSha: "different" });
  const unproven = applyMac(badBackup);
  assert.equal(unproven.ok, false);
  assert.match(unproven.report.at(-1), /백업 .*설치본과 달라 바꾸지 않음/);
  assert.deepEqual(badBackup.calls, ["archive"]);
  assert.equal(readFileSync(join(root, "Applications/App.app/Contents/MacOS/app"), "utf8"), "old");
});

test("Mac 앱을 바꾸는 사이 앱 데이터 파일이 바뀌거나 사라지면 보존 실패다", () => {
  prepareMac();
  const mac = fakeMac({ afterCopy: () => rmSync(join(root, "Library/dev.example/library.json")) });
  const result = applyMac(mac);
  assert.equal(result.ok, false);
  assert.ok(result.report.some((line) => /보존 실패: 파일 .*library\.json: 사라짐/.test(line)));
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

test("새 버전이 추가한 권한은 따로 알리고, 사라지거나 허용 상태가 바뀐 기존 권한은 보존 실패다", () => {
  const before = parseSnapshot(deviceOutput({ files: dataFiles }));
  const withPermissions = (permissions) => ({ ...before, permissions });
  const internet = "android.permission.INTERNET=true";
  const boot = "android.permission.RECEIVE_BOOT_COMPLETED=true";
  const denied = "android.permission.READ_MEDIA_IMAGES=false";
  const granted = "android.permission.READ_MEDIA_IMAGES=true";
  assert.deepEqual(compareSnapshots(before, withPermissions([internet, denied, boot])), {
    changed: [],
    added: [`권한 ${boot}`],
    unverified: [],
  });
  assert.deepEqual(compareSnapshots(before, withPermissions([denied, boot])), {
    changed: [`권한: ${internet} → 없음`],
    added: [`권한 ${boot}`],
    unverified: [],
  });
  // 사용자(user)가 여럿이면 같은 권한의 허용과 미허용이 함께 나온다. 한 사용자만 바뀐 것도 새 권한이 아니라 변경이다.
  assert.deepEqual(compareSnapshots(before, withPermissions([internet, denied, granted])), {
    changed: [`권한: 없음 → ${granted}`],
    added: [],
    unverified: [],
  });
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

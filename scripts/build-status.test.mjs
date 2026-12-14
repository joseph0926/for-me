import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { checkDocVersions, unregisteredApps, checkPnpmInstall, checkProduct, products, parseAdbDevices, parseDumpsysVersion } from "./build-status.mjs";

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), "build-status-")); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

// 수정 시각을 정해서 파일을 만든다. 시각은 분 단위 오프셋이다.
function file(path, content, minute) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
  const time = new Date(Date.UTC(2026, 10, 26, 0, minute));
  utimesSync(full, time, time);
}

function prepareApk(versionName = "0.6.1") {
  file("app/build.gradle.kts", 'val appVersion = "0.6.1"', 0);
  file("app/out/output-metadata.json", JSON.stringify({ elements: [{ versionName, outputFile: "app.apk" }] }), 10);
  file("app/out/app.apk", "apk", 10);
}

const noDevices = { exeVersion: () => null, androidDevices: () => [], androidVersion: () => null };

const videoLike = {
  id: "app",
  name: "앱",
  dir: "app",
  version: { file: "build.gradle.kts", pattern: /val appVersion = "([^"]+)"/ },
  sources: ["src", "build.gradle.kts"],
  builds: [{ label: "APK", kind: "apk", path: "out" }],
  installs: [{ kind: "android", packageId: "dev.example" }],
};

test("소스 버전과 다른 APK는 오래됨으로 판정한다", () => {
  prepareApk("0.6.0");
  const [apk] = checkProduct(root, videoLike, noDevices, "win32").checks;
  assert.equal(apk.state, "old");
  assert.equal(apk.kind, "build");
  assert.equal(apk.cause, "version");
  assert.match(apk.detail, /0\.6\.0, 소스는 0\.6\.1/);
});

test("버전이 같아도 빌드 뒤에 바뀐 소스가 있으면 그 파일을 알린다", () => {
  prepareApk();
  file("app/src/Player.kt", "class Player", 20);
  const [apk] = checkProduct(root, videoLike, noDevices, "win32").checks;
  assert.equal(apk.state, "old");
  // 거울은 버전 불일치만 할 일로 만들므로, 소스만 바뀐 경우는 다른 원인으로 구분돼야 한다.
  assert.equal(apk.cause, "source");
  assert.match(apk.detail, /src\/Player\.kt/);
});

test("빌드 뒤 소스 변경이 없으면 최신이고, 기기가 없으면 설치본은 미확인이다", () => {
  prepareApk();
  file("app/src/Player.kt", "class Player", 5);
  const [apk, device] = checkProduct(root, videoLike, noDevices, "win32").checks;
  assert.equal(apk.state, "ok");
  assert.equal(device.state, "unchecked");
});

test("기기마다 설치된 버전을 소스와 대조한다", () => {
  file("app/build.gradle.kts", 'val appVersion = "0.6.1"', 0);
  const probes = {
    ...noDevices,
    androidDevices: () => ["emulator-5554", "R3CX"],
    androidVersion: (serial) => (serial === "R3CX" ? "0.6.1" : "0.5.0"),
  };
  const [, emulator, phone] = checkProduct(root, videoLike, probes, "win32").checks;
  assert.equal(emulator.state, "old");
  assert.equal(emulator.kind, "install");
  assert.equal(emulator.cause, "version");
  assert.equal(phone.state, "ok");
});

test("다른 운영체제 전용 제품은 점검하지 않고 이유를 남긴다", () => {
  const result = checkProduct(root, { ...videoLike, os: "darwin" }, noDevices, "win32");
  assert.equal(result.checks.length, 0);
  assert.match(result.note, /macOS 전용/);
});

const documented = { ...videoLike, builds: [], installs: [], docVersion: { file: "README.md", pattern: /현재 버전은 (\d+\.\d+\.\d+)입니다/ } };

test("README의 현재 버전이 소스와 같으면 최신, 다르면 버전 차이로 오래됨이다", () => {
  file("app/build.gradle.kts", 'val appVersion = "0.6.1"', 0);
  file("app/README.md", "현재 버전은 0.6.1입니다. 예전 0.5.0 설명", 0);
  const [same] = checkProduct(root, documented, noDevices, "win32").checks;
  assert.equal(same.kind, "docs");
  assert.equal(same.state, "ok");

  file("app/README.md", "현재 버전은 0.6.0입니다.", 0);
  const [stale] = checkProduct(root, documented, noDevices, "win32").checks;
  assert.equal(stale.state, "old");
  assert.equal(stale.cause, "version");
  assert.match(stale.detail, /문서는 0\.6\.0, 소스는 0\.6\.1/);
});

test("README에서 현재 버전 문장이 사라지면 없음으로 알린다", () => {
  file("app/build.gradle.kts", 'val appVersion = "0.6.1"', 0);
  file("app/README.md", "0.6.1의 하루 목표는", 0);
  const [check] = checkProduct(root, documented, noDevices, "win32").checks;
  assert.equal(check.state, "missing");
});

test("문서의 현재 버전은 다른 운영체제 전용 제품도 점검한다", () => {
  file("app/build.gradle.kts", 'val appVersion = "0.6.1"', 0);
  file("app/README.md", "현재 버전은 0.6.0입니다.", 0);
  const result = checkProduct(root, { ...documented, os: "darwin" }, noDevices, "win32");
  assert.match(result.note, /macOS 전용/);
  assert.deepEqual(result.checks.map((check) => [check.kind, check.state]), [["docs", "old"]]);
});

// 커밋 전 검사는 작업 폴더가 아니라 커밋할 내용을 읽으므로, 파일 읽기를 바꿔 끼워 대조한다.
test("커밋할 내용의 문서 현재 버전만 대조하고, 문장 형식이 바뀌면 없음, 옆 저장소 제품은 빼고 본다", () => {
  const gallery = {
    id: "g",
    name: "갤러리",
    dir: "apps/gallery/windows",
    version: { file: "tauri.conf.json", jsonKey: "version" },
    docVersion: { file: "../README.md", pattern: /현재 버전은 [^\n]*Windows (\d+\.\d+\.\d+)/ },
  };
  const other = { ...gallery, id: "o", dir: "../other" };
  const read = (files) => (path) => files[path] ?? null;
  const config = { "apps/gallery/windows/tauri.conf.json": JSON.stringify({ version: "0.3.0" }) };

  const same = checkDocVersions([gallery, other], read({ ...config, "apps/gallery/README.md": "현재 버전은 Android 0.7.1, Windows 0.3.0입니다." }));
  assert.deepEqual(same.map((product) => [product.id, product.checks[0].state]), [["g", "ok"]]);

  const [old] = checkDocVersions([gallery], read({ ...config, "apps/gallery/README.md": "현재 버전은 Android 0.7.1, Windows 0.2.2입니다." }));
  assert.equal(old.checks[0].state, "old");
  assert.match(old.checks[0].detail, /문서는 0\.2\.2, 소스는 0\.3\.0/);

  // 2026-12-14 갤러리 README가 "현재 소스 버전은"으로 바뀌어 대조할 문장이 사라진 경우.
  const [reworded] = checkDocVersions([gallery], read({ ...config, "apps/gallery/README.md": "현재 소스 버전은 Android 0.7.1, Windows 0.3.0입니다." }));
  assert.equal(reworded.checks[0].state, "missing");
});

test("apps 아래 앱 폴더 가운데 제품 목록에 없는 것만 미등록으로 알리고, 플랫폼 하위 폴더는 그 앱으로 센다", () => {
  const productList = [
    { id: "gallery", dir: "apps/gallery" },
    { id: "gallery-windows", dir: "apps/gallery/windows" },
    { id: "today-ref", dir: "../today-ref" },
  ];
  assert.deepEqual(unregisteredApps(productList, ["gallery", "gallery", "new-app", "today-ref"]), ["new-app", "today-ref"]);
  assert.deepEqual(unregisteredApps([{ id: "windows-only", dir: "apps/gallery/windows" }], ["gallery"]), []);
  assert.deepEqual(unregisteredApps(productList, []), []);
});

test("실제 제품 목록은 저장소의 apps 아래 앱 폴더를 모두 등록한다", () => {
  const apps = join(dirname(import.meta.dirname), "apps");
  const folders = readdirSync(apps, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name);
  assert.deepEqual(unregisteredApps(products, folders), []);
});

test("pnpm 설치 뒤 lockfile이 바뀌었거나 설치하지 않았으면 알린다", () => {
  file("web/pnpm-lock.yaml", "lock", 0);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "missing");
  file("web/node_modules/.pnpm/lock.yaml", "lock", 10);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "ok");
  file("web/pnpm-lock.yaml", "lock 2", 20);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "old");
});

test("같은 설치에서 lockfile이 사본보다 조금 늦게 쓰여도 최신이고, 몇 초 넘게 늦으면 오래됨이다", () => {
  const installedAt = Date.UTC(2026, 10, 29, 7, 39, 26, 870);
  const writeAt = (path, ms) => {
    file(path, "lock", 0);
    utimesSync(join(root, path), new Date(ms), new Date(ms));
  };
  writeAt("web/node_modules/.pnpm/lock.yaml", installedAt);
  writeAt("web/pnpm-lock.yaml", installedAt + 2);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "ok");
  writeAt("web/pnpm-lock.yaml", installedAt + 60_000);
  const stale = checkPnpmInstall(join(root, "web"), ".");
  assert.equal(stale.state, "old");
  assert.equal(stale.cause, "lockfile");
});

// pnpm이 설치 상태를 확인하고 남기는 기록. lockfile의 수정 시각(ns)과 크기를 적는다.
function recordProvenLockfile(lockfilePath, minute, size) {
  const mtimeNs = Date.UTC(2026, 10, 26, 0, minute) * 1e6;
  const state = { validation: { files: { [join(root, lockfilePath)]: { mtimeNs, ctimeNs: mtimeNs, size, digest: "d" } } } };
  file("web/node_modules/.pnpm-workspace-state-v1.json", JSON.stringify(state), minute + 1);
}

test("설치할 것이 없어 사본을 다시 쓰지 않은 설치도 pnpm이 지금 lockfile로 확인한 기록이 있으면 최신이다", () => {
  file("web/node_modules/.pnpm/lock.yaml", "lock", 10);
  file("web/pnpm-lock.yaml", "lock 2", 20);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "old");

  recordProvenLockfile("web/pnpm-lock.yaml", 20, "lock 2".length);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "ok");
});

test("pnpm이 확인한 뒤 lockfile이 다시 바뀌었거나 기록을 읽지 못하면 오래됨이다", () => {
  file("web/node_modules/.pnpm/lock.yaml", "lock", 10);
  file("web/pnpm-lock.yaml", "lock 2", 20);
  recordProvenLockfile("web/pnpm-lock.yaml", 20, "lock 2".length);

  file("web/pnpm-lock.yaml", "lock 3", 30);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "old");
  // 수정 시각이 같아도 크기가 다르면 확인한 그 파일이 아니다.
  file("web/pnpm-lock.yaml", "lock 22", 20);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "old");

  file("web/pnpm-lock.yaml", "lock 2", 20);
  file("web/node_modules/.pnpm-workspace-state-v1.json", "{", 21);
  assert.equal(checkPnpmInstall(join(root, "web"), ".").state, "old");
});

test("adb 기기 목록에서 연결된 기기만 고른다", () => {
  const output = "List of devices attached\nemulator-5554\tdevice\nR3CX\tunauthorized\n\n";
  assert.deepEqual(parseAdbDevices(output), ["emulator-5554"]);
});

test("dumpsys 출력에서 versionName을 읽고, 설치되지 않았으면 null이다", () => {
  assert.equal(parseDumpsysVersion("    versionCode=601 minSdk=26\n    versionName=0.6.1\n"), "0.6.1");
  assert.equal(parseDumpsysVersion("Unable to find package: dev.forme.video\n"), null);
});

test("기기 하나의 설치 버전 조회가 실패해도 다음 기기를 대조한다", () => {
  prepareApk();
  const probes = {
    androidDevices: () => ["disconnected", "connected"],
    androidVersion(serial) {
      if (serial === "disconnected") throw new Error("offline");
      return "0.6.1";
    },
  };
  const { checks } = checkProduct(root, videoLike, probes);
  assert.deepEqual(checks.map((c) => c.state), ["ok", "unchecked", "ok"]);
  assert.match(checks[1].detail, /조회 실패/);
});

test("기기 목록 조회 실패와 기기가 없는 경우를 구분한다", () => {
  prepareApk();
  const probes = { androidDevices() { throw new Error("adb failure"); } };
  const { checks } = checkProduct(root, videoLike, probes);
  assert.deepEqual(checks.map((c) => c.state), ["ok", "unchecked"]);
  assert.match(checks[1].detail, /목록 조회 실패/);
});

test("소스 버전 선언을 읽지 못하면 APK와 설치 버전 대조는 미확인이다", () => {
  prepareApk();
  file("app/build.gradle.kts", "// 버전 선언 누락", 0);
  const probes = { androidDevices: () => ["connected"], androidVersion: () => "0.6.1" };
  const [apk, device] = checkProduct(root, videoLike, probes).checks;
  assert.equal(apk.state, "unchecked");
  assert.equal(device.state, "unchecked");
  assert.match(device.detail, /소스 버전/);
});

// Tauri 실행 파일처럼 설치 형식 표시를 담은 빌드 결과와, 그 설치본을 만든다.
function prepareTauriInstall(installedContent) {
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  file("app/target/app.exe", "head__TAURI_BUNDLE_TYPE_VAR_UNKtail", 10);
  file("installed/app.exe", installedContent, 11);
}

function tauriLike(install) {
  return {
    id: "app",
    name: "앱",
    dir: "app",
    version: { file: "tauri.conf.json", jsonKey: "version" },
    installs: [{ kind: "exe", label: "설치본", path: join(root, "installed/app.exe"), sameAs: "target/app.exe", ...install }],
  };
}

const exeProbes = { ...noDevices, exeVersion: () => "0.6.0" };

test("Tauri 설치 파일이 바꾼 설치 형식 표시만 다르면 같은 빌드로 판정한다", () => {
  prepareTauriInstall("head__TAURI_BUNDLE_TYPE_VAR_NSStail");
  const [installed] = checkProduct(root, tauriLike({ tauriBundleType: "NSS" }), exeProbes, "win32").checks;
  assert.equal(installed.state, "ok");
  assert.match(installed.detail, /설치 형식 표시\(NSS\)만 다른 같은 빌드/);
});

test("설치 형식 표시 밖의 내용이 다르면 Tauri 설치본도 다른 파일로 판정한다", () => {
  prepareTauriInstall("HEAD__TAURI_BUNDLE_TYPE_VAR_NSStail");
  const [installed] = checkProduct(root, tauriLike({ tauriBundleType: "NSS" }), exeProbes, "win32").checks;
  assert.equal(installed.state, "old");
  assert.equal(installed.cause, "content");
});

test("설치 형식 표시가 선언과 다르면 다른 파일로 판정한다", () => {
  prepareTauriInstall("head__TAURI_BUNDLE_TYPE_VAR_MSItail");
  const [installed] = checkProduct(root, tauriLike({ tauriBundleType: "NSS" }), exeProbes, "win32").checks;
  assert.equal(installed.state, "old");
  assert.equal(installed.cause, "content");
});

test("실행 파일을 그대로 복사한 설치본은 설치 형식 표시가 달라도 다른 파일로 판정한다", () => {
  prepareTauriInstall("head__TAURI_BUNDLE_TYPE_VAR_NSStail");
  const [installed] = checkProduct(root, tauriLike({}), exeProbes, "win32").checks;
  assert.equal(installed.state, "old");
  assert.equal(installed.cause, "content");
});

// macOS 앱 번들 설치본. Info.plist는 appInfo가 대신 읽고, 실행 파일만 실제 파일로 만든다.
function prepareApp(path, executable, minute) {
  file(`${path}/Contents/MacOS/app`, executable, minute);
}

function macLike(install = {}) {
  return {
    id: "app",
    name: "앱",
    dir: "app",
    version: { file: "tauri.conf.json", jsonKey: "version" },
    installs: [
      { kind: "app", label: "Mac 설치본", path: join(root, "Applications/App.app"), bundleId: "dev.example", sameAs: "target.noindex/App.app", ...install },
    ],
  };
}

function macProbes({ version = "0.6.0", bundleId = "dev.example", found = [join(root, "Applications/App.app")] } = {}) {
  return { ...noDevices, appInfo: () => ({ bundleId, version, executable: "app" }), spotlight: () => found };
}

test("Mac 설치본의 버전이나 번들 식별자가 다르면 오래됨이다", () => {
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  prepareApp("Applications/App.app", "exe", 10);
  const [byVersion] = checkProduct(root, macLike(), macProbes({ version: "0.5.0" }), "darwin").checks;
  assert.equal(byVersion.state, "old");
  assert.equal(byVersion.cause, "version");
  assert.match(byVersion.detail, /0\.5\.0, 소스는 0\.6\.0/);
  const [byId] = checkProduct(root, macLike(), macProbes({ bundleId: "dev.other" }), "darwin").checks;
  assert.equal(byId.state, "old");
  assert.equal(byId.cause, "content");
});

test("Mac 설치본의 실행 파일이 빌드 결과와 같으면 최신, 다르면 오래됨이다", () => {
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  prepareApp("Applications/App.app", "exe", 10);
  prepareApp("app/target.noindex/App.app", "exe", 9);
  const [same, search] = checkProduct(root, macLike(), macProbes(), "darwin").checks;
  assert.equal(same.state, "ok");
  assert.match(same.detail, /같은 실행 파일/);
  assert.equal(search.state, "ok");

  prepareApp("app/target.noindex/App.app", "new exe", 12);
  const [changed] = checkProduct(root, macLike(), macProbes(), "darwin").checks;
  assert.equal(changed.state, "old");
  assert.equal(changed.cause, "content");
});

test("Mac 앱 빌드 결과는 번들 버전을 소스와 대조하고, 빌드 뒤 바뀐 소스가 있으면 오래됨이다", () => {
  const product = { ...macLike(), installs: [], sources: ["src"], builds: [{ label: "릴리스 앱", kind: "app", path: "target.noindex/App.app" }] };
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  file("app/src/main.ts", "code", 5);
  prepareApp("app/target.noindex/App.app", "exe", 10);
  const [ok] = checkProduct(root, product, macProbes(), "darwin").checks;
  assert.equal(ok.state, "ok");
  assert.match(ok.detail, /^0\.6\.0, /);

  const [byVersion] = checkProduct(root, product, macProbes({ version: "0.5.0" }), "darwin").checks;
  assert.equal(byVersion.cause, "version");

  file("app/src/main.ts", "changed", 12);
  const [bySource] = checkProduct(root, product, macProbes(), "darwin").checks;
  assert.equal(bySource.cause, "source");

  rmSync(join(root, "app/target.noindex"), { recursive: true });
  const [missing] = checkProduct(root, product, macProbes(), "darwin").checks;
  assert.equal(missing.state, "missing");
});

test("앱 검색이 한글 이름을 자모로 나눠 돌려줘도 같은 설치본으로 본다", () => {
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  prepareApp("Applications/한글.app", "exe", 10);
  const path = join(root, "Applications/한글.app");
  const probes = macProbes({ found: [path.normalize("NFD")] });
  const [, search] = checkProduct(root, macLike({ path }), probes, "darwin").checks;
  assert.equal(search.state, "ok");
});

test("앱 검색에 설치본 밖의 사본이 나오거나 빌드 결과가 색인되는 폴더에 있으면 오래됨이다", () => {
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  prepareApp("Applications/App.app", "exe", 10);
  const copy = join(root, "Downloads/App.app");
  const [, found] = checkProduct(root, macLike(), macProbes({ found: [join(root, "Applications/App.app"), copy] }), "darwin").checks;
  assert.equal(found.state, "old");
  assert.equal(found.cause, "duplicate");
  assert.ok(found.detail.includes(copy), found.detail);

  // 색인 반영 전이라 검색에 나오지 않은 빌드 결과도 사본으로 센다.
  prepareApp("app/target/App.app", "exe", 9);
  const [, unindexed] = checkProduct(root, macLike({ sameAs: "target/App.app" }), macProbes(), "darwin").checks;
  assert.equal(unindexed.state, "old");
  assert.ok(unindexed.detail.includes(join("target", "App.app")), unindexed.detail);
});

test("앱 검색에 설치본이 나오지 않으면 미확인이고, 설치본이 없으면 없음이다", () => {
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  const [missing] = checkProduct(root, macLike(), macProbes(), "darwin").checks;
  assert.equal(missing.state, "missing");

  prepareApp("Applications/App.app", "exe", 10);
  const [, search] = checkProduct(root, macLike(), macProbes({ found: [] }), "darwin").checks;
  assert.equal(search.state, "unchecked");
});

test("설치 경로에 없어도 같은 앱이 다른 곳에 있으면 옛 이름이나 옮겨진 설치본으로 오래됨이고, 빌드 결과만 있으면 없음이다", () => {
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  const oldName = join(root, "Applications/Old Name.app");
  const [moved] = checkProduct(root, macLike(), macProbes({ found: [oldName] }), "darwin").checks;
  assert.equal(moved.state, "old");
  assert.equal(moved.cause, "elsewhere");
  assert.match(moved.detail, /Old Name\.app/);

  const build = join(realpathSync(root), "app/target.noindex/App.app");
  const [buildOnly] = checkProduct(root, macLike(), macProbes({ found: [build] }), "darwin").checks;
  assert.equal(buildOnly.state, "missing");
  const [failed] = checkProduct(root, macLike(), { ...macProbes(), spotlight: () => { throw new Error("mdfind"); } }, "darwin").checks;
  assert.equal(failed.state, "missing");
});

test("macOS 전용 설치본은 Windows에서 점검하지 않는다", () => {
  file("app/tauri.conf.json", JSON.stringify({ version: "0.6.0" }), 0);
  const product = macLike({ os: "darwin" });
  assert.deepEqual(checkProduct(root, product, macProbes(), "win32").checks, []);
});

const todayRef = products.find((p) => p.id === "today-ref");
const todayRefCaptures = new URL("../../today-ref/scripts/captures.ts", import.meta.url);

test("옆 저장소의 갤러리 캡처와 완성작 사진 변경 및 빈 템플릿 빌드를 구분한다", { skip: !existsSync(todayRefCaptures) }, (t) => {
  // root 옆에 today-ref 저장소를 두도록 한 단계 안쪽을 for-me로 쓴다.
  file("today-ref/gallery/dist/index.html", "gallery", 10);
  file("today-ref/works/demo/package.json", "{}", 5);
  file("today-ref/works/demo/dist/index.html", "demo", 10);
  file("today-ref/works/demo/public/photo.jpg", "photo", 20);
  file("captures/topic/image.png", "capture", 20);
  mkdirSync(join(root, "today-ref/template/dist"), { recursive: true });
  mkdirSync(join(root, "for-me"));
  const previous = process.env.TODAY_REF_CAPTURES;
  process.env.TODAY_REF_CAPTURES = join(root, "captures");
  t.after(() => {
    if (previous === undefined) delete process.env.TODAY_REF_CAPTURES;
    else process.env.TODAY_REF_CAPTURES = previous;
  });
  const [gallery, template, work] = checkProduct(join(root, "for-me"), todayRef, noDevices).checks;
  assert.equal(gallery.state, "old");
  assert.match(gallery.detail, /topic\/image\.png/);
  assert.equal(template.state, "missing");
  assert.equal(work.state, "old");
  assert.match(work.detail, /public\/photo\.jpg/);
});

test("보관 뒤 남은 설치 폴더와 빌드 결과를 빼고 현재 완성작의 누락만 보고한다", { skip: !existsSync(todayRefCaptures) }, () => {
  mkdirSync(join(root, "for-me"));
  mkdirSync(join(root, "today-ref/works/past/node_modules"), { recursive: true });
  file("today-ref/works/built/dist/index.html", "old", 10);
  file("today-ref/works/current/package.json", "{}", 20);
  const { checks } = checkProduct(join(root, "for-me"), todayRef, noDevices);
  const works = checks.filter((check) => check.label.startsWith("완성작 "));
  assert.deepEqual(works.map(({ label, state }) => [label, state]), [["완성작 current", "missing"]]);
});

test("옆 저장소가 없는 머신에서는 점검하지 않고 이유를 남긴다", () => {
  mkdirSync(join(root, "for-me"));
  const result = checkProduct(join(root, "for-me"), todayRef, noDevices);
  assert.deepEqual(result.checks, []);
  assert.match(result.note, /저장소가 없어/);
});

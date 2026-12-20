// 연결한 휴대폰 한 대만 다룬다. 인자 없이는 설치 파일을 만들거나 설치하지 않는다.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  adbName, androidSdkRoot, checkBuild, products, readArtifact, readSourceVersion, sha256,
} from "./build-status.mjs";
import { adbShell, compareSnapshots, findAapt, snapshot } from "./build-sync.mjs";
import { availableKeys, groups, javaTool } from "./phone-keys.mjs";

const root = resolve(import.meta.dirname, "..");
// 별도 저장소의 앱은 폰에서만 관리하고 가상 기기 자동 설치 목록에는 넣지 않는다.
const phoneProducts = [...products, {
  id: "quit-smoking",
  name: "금연",
  dir: "../quit-smoking",
  version: { file: "app/build.gradle.kts", pattern: /val appVersion = "([^"]+)"/ },
  sources: ["app/src", "app/schemas", "app/build.gradle.kts", "build.gradle.kts", "settings.gradle.kts",
    "gradle.properties", "gradle", "gradlew", "gradlew.bat"],
  builds: [{ label: "디버그 APK", kind: "apk", path: "app/build/outputs/apk/debug" }],
  rebuild: { args: ["--no-daemon", ":app:testDebugUnitTest", ":app:assembleDebug", ":app:lintDebug"] },
  installs: [{ kind: "android", packageId: "io.github.joseph0926.quitsmoking", apk: "app/build/outputs/apk/debug" }],
}, {
  id: "cognition",
  name: "인지 측정실",
  dir: "../study/cognition/android",
  version: { file: "../package.json", jsonKey: "version" },
  sources: ["app/src", "app/build.gradle", "settings.gradle", "gradle", "gradlew", "gradlew.bat",
    "../web", "../package.json", "../pnpm-lock.yaml", "../tsconfig.json", "../vite.config.ts",
    "../storage.ts", "../scripts/version-check.ts", "../tests"],
  builds: [{ label: "개인용 APK", kind: "apk", path: "app/build/outputs/apk/personal" }],
  rebuild: { args: ["--no-daemon", ":app:checkWeb", ":app:assemblePersonal"] },
  installs: [{ kind: "android", packageId: "kr.gyeol.lab", apk: "app/build/outputs/apk/personal" }],
}];
// 폰에는 릴리스를 설치한다. 디버그 빌드는 누른 뒤 첫 반응과 실행이 느리다(각 앱 docs/performance.md의 디버그와 릴리스 비교).
// 여기에 없는 앱은 폰용 빌드가 하나뿐이라 가상 기기에 설치하는 것과 같은 APK를 쓴다.
const releaseOnPhone = new Set(["video", "gallery", "music", "english"]);
const apps = groups.flatMap(group => group.ids.map(id => {
  const product = phoneProducts.find(item => item.id === id);
  const install = product.installs.find(item => item.kind === "android");
  const build = product.builds.find(item => item.kind === "apk" &&
    (releaseOnPhone.has(id) ? item.path.endsWith("/release") : item.path === install.apk));
  return { product, build, packageId: install.packageId, group };
}));

export function selectApps(ids, hasFolder = existsSync) {
  if (ids.length) return apps.filter(app => ids.includes(app.product.id));
  return apps.filter(({ product }) => !product.dir.startsWith("../") || hasFolder(join(root, product.dir)));
}

function run(program, args, message, options = {}) {
  const result = spawnSync(program, args, {
    encoding: "utf8", windowsHide: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024, ...options,
  });
  if (result.error || result.status !== 0) throw Error(message);
  return result.stdout.trim();
}

function tools() {
  const sdk = androidSdkRoot();
  const aapt = findAapt(sdk, process.platform);
  if (!aapt) throw Error("Android SDK의 platform-tools와 build-tools를 확인하세요.");
  const adb = join(sdk, "platform-tools", adbName(process.platform));
  const signer = join(dirname(aapt), "lib", "apksigner.jar");
  return { adb, aapt, signer };
}

export function selectPhone(output) {
  const physical = output.split(/\r?\n/).filter(line =>
    line.trim() && !line.startsWith("List of devices") && !line.startsWith("emulator-"));
  if (physical.length !== 1) throw Error("USB로 휴대폰 한 대만 연결하세요.");
  const [serial, state] = physical[0].trim().split(/\s+/);
  if (state !== "device") throw Error("휴대폰 잠금을 풀고 USB 디버깅을 허용하세요.");
  return serial;
}

function phone(adb) {
  const serial = selectPhone(run(adb, ["devices"], "기기 목록을 읽지 못했습니다."));
  if (run(adb, ["-d", "get-serialno"], "USB 연결을 확인하세요.") !== serial) throw Error("USB 기기를 확인하세요.");
  const shell = command => adbShell(adb, serial, command).trim();
  if (shell("getprop ro.kernel.qemu") === "1" || shell("getprop ro.boot.qemu") === "1" ||
      shell("am get-current-user") !== "0") throw Error("실제 휴대폰의 기본 사용자에서 실행하세요.");
  return { serial, shell, model: shell("getprop ro.product.model") };
}

function basePath(device, pkg) {
  const paths = device.shell("pm path --user 0 " + pkg).split(/\r?\n/);
  const path = paths[0].slice("package:".length);
  if (paths.length !== 1 || !paths[0].startsWith("package:") || !/^\/data\/app\/[\w=+./~-]+\/base\.apk$/.test(path) ||
      !path.includes("/" + pkg + "-")) throw Error("단일 설치 파일을 확인하지 못했습니다.");
  return path;
}

export function parseSigner(text) {
  const digests = [...text.matchAll(/certificate SHA-256 digest:\s*([a-f0-9]{64})\b/gi)].map(m => m[1].toLowerCase());
  if (!digests.length || new Set(digests).size !== 1) throw Error("서명 하나를 확인할 수 없습니다.");
  return digests[0];
}

function readBadging(sdk, file) {
  const badging = run(sdk.aapt, ["dump", "badging", file], "APK 정보를 읽지 못했습니다.");
  const match = badging.match(/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m);
  if (!match) throw Error("APK의 앱 이름이나 버전을 확인할 수 없습니다.");
  return { pkg: match[1], code: Number(match[2]), version: match[3] };
}

export function inspectApk(sdk, file) {
  const badging = readBadging(sdk, file);
  const cert = run(javaTool("java"), ["-jar", sdk.signer, "verify", "--print-certs", file], "APK 서명 검증 실패");
  return { ...badging, fingerprint: parseSigner(cert), hash: sha256(readFileSync(file)) };
}

function installed(sdk, device, pkg, dir) {
  const packages = device.shell("pm list packages --user 0 " + pkg);
  if (!packages.split(/\r?\n/).includes("package:" + pkg)) {
    if (packages && !packages.startsWith("package:")) throw Error("설치 목록을 확인하지 못했습니다.");
    return null;
  }
  const path = basePath(device, pkg);
  const local = join(dir, "installed.apk");
  run(sdk.adb, ["-s", device.serial, "pull", path, local], "폰의 APK를 확인하지 못했습니다.", { timeout: 120000 });
  const info = inspectApk(sdk, local);
  if (info.pkg !== pkg) throw Error("설치된 앱 식별자가 다릅니다.");
  return info;
}

export function buildApk(app, folder) {
  const { product, build } = app;
  const version = readSourceVersion(folder, product.version);
  if (!version) throw Error("소스 버전을 확인하지 못했습니다.");
  const check = checkBuild(folder, build, version, product.sources);
  if (check.state !== "ok") {
    console.log("  빌드와 자동 검사 중입니다.");
    const windows = process.platform === "win32";
    const args = [...product.rebuild.args, "-Pandroid.builder.sdkDownload=false"];
    // 금연 저장소의 gradlew에는 실행 권한이 없어 Mac에서도 셸로 읽어 실행한다.
    const program = windows ? process.env.ComSpec : "/bin/sh";
    run(program, windows ? ["/d", "/c", ".\\gradlew.bat", ...args] : ["./gradlew", ...args],
      "빌드 또는 자동 검사 실패. 앱 폴더의 Gradle 검사 결과를 확인하세요.", {
        cwd: folder, timeout: 1200000, env: { ...process.env, ANDROID_HOME: androidSdkRoot() },
      });
  }
  const apk = readArtifact(folder, build);
  if (apk?.version !== version) throw Error("빌드한 APK와 소스 버전이 다릅니다.");
  return apk.path;
}

export function signCopy(sdk, source, target, key) {
  run(javaTool("java"), ["-jar", sdk.signer, "sign", "--ks", key, "--ks-key-alias", "androiddebugkey",
    "--ks-pass", "stdin", "--out", target, source], "APK 서명 실패", { input: "android\n" });
  return inspectApk(sdk, target);
}

export function checkCandidate(old, next, version) {
  if (next.pkg !== old.pkg || next.version !== version) throw Error("APK의 앱 식별자 또는 버전 불일치");
  if (next.code <= old.code) throw Error("설치된 버전보다 높지 않아 건너뜁니다.");
  if (next.fingerprint !== old.fingerprint) throw Error("폰과 APK의 서명이 다릅니다.");
}

// 파일 주소와 파일 이름은 보고하지 않는다. 계속 쓸 수 있는 권한만 비교한다.
export function grants(text, pkg) {
  if (!text.includes("ACTIVITY MANAGER URI PERMISSIONS")) return null;
  const found = [];
  for (const block of text.split(/\bUriPermission\{/).slice(1)) {
    if (block.match(/\btargetPkg=(\S+)/)?.[1] !== pkg) continue;
    const mode = block.match(/\bpersisted=(0x[\da-f]+)/i)?.[1];
    const uri = block.match(/^[^\n]*? (content:\/\/[^\n]+)\}/)?.[1];
    if (!mode || !uri) return null;
    if (Number(mode)) found.push(sha256(uri + "|" + mode));
  }
  return found.sort();
}

function capture(sdk, device, pkg) {
  const state = snapshot(sdk.adb, device.serial, pkg);
  state.grants = grants(device.shell("dumpsys activity permissions"), pkg);
  if (!state.firstInstallTime.length || !state.versionCode) throw Error("설치 시각이나 버전 확인 실패");
  return state;
}

export function preservation(before, after) {
  const { changed } = compareSnapshots(before, after);
  if (before.grants && after.grants && before.grants.some(item => !after.grants.includes(item))) changed.push("파일 접근 권한");
  if (changed.length) {
    const fields = changed.map(change => change.startsWith("파일 ") && change !== "파일 접근 권한" ? "데이터 파일" : change.split(":")[0]);
    throw Error("설치 완료 후 변경 감지  " + [...new Set(fields)].join(", ") + ". 앱에서 확인하세요.");
  }
  const files = before.files && after.files ? "데이터 파일 " + Object.keys(before.files).length + "개 일치" : "데이터 파일 미확인";
  const access = before.grants && after.grants ? "저장된 파일 권한 " + before.grants.length + "개 유지" : "파일 권한 미확인";
  return "최초 설치 시각과 권한 유지, " + files + ", " + access;
}

function currentHash(device, pkg) {
  return device.shell("sha256sum '" + basePath(device, pkg) + "'").split(/\s+/)[0];
}

export function installChecked(old, next, io) {
  const before = io.capture();
  if (Number(before.versionCode) !== old.code || io.currentHash() !== old.hash || !io.samePhone()) {
    throw Error("폰 또는 설치본이 바뀌어 중단했습니다.");
  }
  io.install();
  const after = io.capture();
  if (Number(after.versionCode) !== next.code || after.versionName !== next.version || io.currentHash() !== next.hash) {
    throw Error("설치 후 APK가 예상과 다릅니다.");
  }
  return preservation(before, after);
}

// 처음 설치할 때와 덮어 설치할 때 모두 등록된 인증서로 임시 사본만 서명한다.
function prepareSignedCopy(app, dir, sdk, key, version, old) {
  const apk = buildApk(app, join(root, app.product.dir));
  const input = join(dir, "build.apk");
  copyFileSync(apk, input);
  // 갤러리, 음악, 영어의 릴리스는 서명 없이 빌드된다. 인증서는 아래에서 서명한 사본으로 검증한다.
  const info = readBadging(sdk, input);
  if (info.pkg !== app.packageId || info.version !== version || (old && info.code <= old.code)) {
    throw Error("앱 식별자나 버전이 맞지 않거나 폰이 더 최신입니다.");
  }
  const file = join(dir, "update.apk");
  const next = signCopy(sdk, input, file, key);
  if (next.pkg !== app.packageId || next.version !== version || next.code !== info.code ||
      next.fingerprint !== app.group.fingerprint) throw Error("서명한 사본의 앱, 버전 또는 인증서 불일치");
  if (old) checkCandidate(old, next, version);
  return { file, next };
}

export function prepareFirstInstall(id, dir) {
  const [app] = selectApps([id]);
  if (!app) throw Error("폰 앱 설정에 등록되지 않은 앱입니다.");
  const key = availableKeys().get(app.group.fingerprint);
  if (!key) throw Error(app.group.label + " 키 미등록. 폰 앱 설정에서 가져오세요.");
  const version = readSourceVersion(join(root, app.product.dir), app.product.version);
  if (!version) throw Error("소스 버전 미확인");
  return prepareSignedCopy(app, dir, tools(), key, version);
}

function updateOne(app, ctx, dir) {
  const { product, packageId, group } = app;
  const { sdk, device, keys, action } = ctx;
  const old = installed(sdk, device, packageId, dir);
  if (!old) return { message: "설치되지 않아 건너뜀" };
  if (old.fingerprint !== group.fingerprint) throw Error("등록 대상 서명과 폰의 서명이 다릅니다. 건너뜁니다.");
  const folder = join(root, product.dir);
  const version = readSourceVersion(folder, product.version);
  if (!version) throw Error("소스 버전 미확인");
  if (old.version === version) return { message: version + " 버전 동일" };
  const key = keys.get(old.fingerprint);
  if (!key) throw Error(group.label + " 키 미등록. 폰 앱 설정에서 가져오세요.");
  const versions = old.version + " → " + version;
  if (action === "check") return { message: versions + " 키 일치, 설치 전" };
  const { file, next } = prepareSignedCopy(app, dir, sdk, key, version, old);
  const read = () => capture(sdk, device, packageId);
  if (action === "prepare") {
    const before = read();
    if (currentHash(device, packageId) !== old.hash) throw Error("설치본이 바뀌었습니다.");
    return { message: versions + " 서명 검증 완료, 설치 안 함. 저장된 파일 권한 " + (before.grants?.length ?? "미확인") };
  }
  if (action !== "apply") throw Error("설치 요청이 없습니다.");
  const result = installChecked(old, next, {
    capture: read,
    currentHash: () => currentHash(device, packageId),
    samePhone: () => phone(sdk.adb).serial === device.serial,
    install: () => {
      if (sha256(readFileSync(file)) !== next.hash) throw Error("설치할 파일이 바뀌었습니다.");
      console.log("  " + versions + " 덮어 설치 중");
      const output = run(sdk.adb, ["-s", device.serial, "install", "-r", file],
        "설치 명령 실패. 폰에서 버전을 확인하세요.", { timeout: 300000 });
      if (!/^Success\s*$/m.test(output)) throw Error("설치 결과 미확인");
    },
  });
  return { updated: true, message: versions + " 업데이트 완료\n  " + result };
}

export async function main(args) {
  const [mode = "--check", ...ids] = args;
  if (!["--check", "--prepare", "--apply"].includes(mode) || ids.some(id => !apps.some(a => a.product.id === id))) {
    throw Error("사용법  node scripts/phone-update.mjs [--check | --prepare | --apply] [" +
      apps.map(app => app.product.id).join(" ") + "]");
  }
  const sdk = tools();
  const device = phone(sdk.adb);
  const lock = createServer(socket => socket.destroy());
  const address = process.platform === "win32" ? "\\\\.\\pipe\\forme-phone-update" : join(tmpdir(), "forme-phone-" + process.getuid() + ".sock");
  await new Promise((resolve, reject) => {
    lock.once("error", () => reject(Error("다른 업데이트가 진행 중이거나 실행 잠금을 얻지 못했습니다.")));
    lock.listen(address, resolve);
  });
  try {
    console.log("\n" + device.model + "   " + (mode === "--apply" ? "폰 앱 업데이트" : "설치하지 않고 점검"));
    const ctx = { sdk, device, keys: availableKeys(), action: mode.slice(2) };
    let failed = 0;
    let updated = 0;
    for (const app of selectApps(ids)) {
      console.log("\n" + app.product.name);
      const dir = mkdtempSync(join(tmpdir(), "forme-update-"));
      try {
        const result = updateOne(app, ctx, dir);
        if (result.updated) updated++;
        console.log("  " + result.message);
      } catch (error) {
        failed++;
        console.error("  확인 필요  " + (error.code || error.cmd ? "기기 연결 또는 파일을 확인하세요." : error.message));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    const summary = mode === "--apply" ? "업데이트 완료 " + updated + "개" : "점검 완료";
    console.log("\n" + summary + (failed ? " / 확인 필요 " + failed + "건" : ""));
    return failed ? 1 : 0;
  } finally {
    lock.close();
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.code || error.cmd ? "기기 연결과 실행 환경을 확인하세요." : error.message);
    process.exitCode = 1;
  }
}

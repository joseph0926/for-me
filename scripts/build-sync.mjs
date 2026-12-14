#!/usr/bin/env node
// build-status.mjs가 오래됐거나 없다고 판정한 산출물과 설치본을 맞춘다. 인자 없이 실행하면 할 일만 보여 주고,
// --apply를 붙이면 빌드하고 Android 기기에 디버그 APK를 덮어쓰기 설치하며, via가 replace인 Mac 앱은 기존 앱을 백업한 뒤
// 같은 경로에 바꿔 넣는다. 대상과 명령은 build-status.mjs의
// products가, 절차와 승인 경계는 docs/development.md의 "빌드와 설치본 맞추기"가 소유한다.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  adbName,
  androidSdkRoot,
  checkProduct,
  expandPath,
  formatTime,
  noAndroidDevice,
  products,
  readAppBundle,
  readArtifact,
  sha256,
  stateLabels,
  systemProbes,
} from "./build-status.mjs";

const usage = "사용법: node scripts/build-sync.mjs [제품 id...] [--apply] [--avd 가상 기기 이름]";

function isIssue(check) {
  return check.state === "old" || check.state === "missing";
}

function commandText(command, platform) {
  return [programFor(command.program, platform), ...command.args].join(" ");
}

function programFor(program, platform) {
  if (program !== "gradlew") return program;
  return platform === "win32" ? "gradlew.bat" : "./gradlew";
}

// 이 머신에서 점검하는 산출물 정의. checkProduct와 같은 규칙으로 고른다.
function productBuilds(productDir, product, platform) {
  const builds = typeof product.builds === "function" ? product.builds(productDir) : (product.builds ?? []);
  return builds.filter((build) => !build.os || build.os === platform);
}

// 점검 결과 하나에서 맞출 일을 정한다. steps는 --apply가 실행하는 일, manual은 사람이 할 일, skipped는 하지 않는 일이다.
// env.avds는 이 머신의 가상 기기 이름, env.avd는 --avd로 고른 이름이다.
export function planProduct(product, result, env) {
  const plan = { product, result, issues: result.checks.filter(isIssue), steps: [], manual: [], skipped: [] };
  if (plan.issues.length === 0) return plan;
  const productDir = env.productDir;

  if (plan.issues.some((check) => check.kind === "deps")) {
    if (product.depsInstall) plan.steps.push({ type: "deps", command: product.depsInstall });
    else plan.manual.push(`의존성: ${product.dir}/README.md의 설치 명령을 따릅니다`);
  }
  const rebuild = plan.issues.some((check) => check.kind === "build");
  if (rebuild) {
    if (product.rebuild) plan.steps.push({ type: "build", command: product.rebuild });
    else plan.manual.push(`빌드: ${product.dir}/README.md의 빌드 명령을 따릅니다`);
  }

  for (const install of (product.installs ?? []).filter((item) => !item.os || item.os === env.platform)) {
    if (install.kind === "android") planAndroid(plan, install, rebuild, env);
    else if (install.kind === "exe") planExe(plan, install, productDir, env);
    else if (install.kind === "app" && install.via === "replace") planMacApp(plan, install, rebuild);
    else if (install.kind === "app" && plan.issues.some((check) => check.kind === "install")) {
      plan.manual.push(`${install.label}: docs/development.md의 macOS 앱 설치본 관리 절차대로 ${install.path}를 맞춥니다`);
    }
  }
  return plan;
}

function planAndroid(plan, install, rebuild, env) {
  const devices = plan.result.checks.filter((check) => check.kind === "install" && check.serial);
  const stale = devices.filter((check) => check.state === "old").map((check) => check.serial);
  for (const check of devices.filter((item) => item.state === "missing")) {
    plan.skipped.push(`${check.serial}: 앱이 설치되지 않은 기기에는 새로 설치하지 않습니다`);
  }
  // 기기가 없을 때는 이번에 다시 빌드하는 경우에만 가상 기기를 켠다. 빌드가 최신이면 확인할 이유가 없다.
  const noDevice = plan.result.checks.some((check) => check.kind === "install" && check.detail === noAndroidDevice);
  let boot = null;
  if (noDevice && rebuild) {
    if (env.avd) boot = env.avd;
    else if (env.avds.length === 1) boot = env.avds[0];
    else if (env.avds.length === 0) plan.skipped.push("가상 기기가 없어 설치본을 확인하지 않습니다");
    else plan.skipped.push(`가상 기기가 여러 개라 고르지 않았습니다: --avd로 하나를 고릅니다 (${env.avds.join(", ")})`);
  }
  if (stale.length > 0 || boot) plan.steps.push({ type: "android", install, serials: stale, boot });
  if (stale.length > 0 || boot || rebuild) plan.skipped.push("서명하지 않은 릴리스 APK는 기기에 설치하지 않습니다");
}

// 설치된 Mac 앱만 바꾼다. 다시 빌드하면 버전이 같아도 내용이 달라질 수 있어 적용할 때 번들 내용을 비교해 정한다.
// 앱 검색에 나온 다른 사본은 사용자가 만든 것일 수 있어 사람이 정리한다.
function planMacApp(plan, install, rebuild) {
  const check = plan.result.checks.find((item) => item.kind === "install" && item.label === install.label);
  if (check?.state === "missing") {
    plan.skipped.push(`${install.label}: 설치되지 않은 앱은 새로 설치하지 않습니다`);
    return;
  }
  // 이름이 바뀌었거나 옮겨진 설치본은 어느 쪽을 남길지 사용자가 정한다.
  if (check?.cause === "elsewhere") {
    plan.manual.push(`${install.label}: ${check.detail}. 그 앱을 백업하거나 휴지통으로 옮긴 뒤 ${install.path}에 설치합니다`);
    return;
  }
  if (check?.state === "old" || rebuild) plan.steps.push({ type: "mac", install });
  const search = plan.issues.find((item) => item.kind === "install" && item.cause === "duplicate");
  if (search) {
    plan.manual.push(`${search.label}: docs/development.md의 macOS 앱 설치본 관리 절차대로 설치본 밖의 사본을 휴지통이나 백업으로 옮깁니다`);
  }
}

// Windows 설치본은 사람이 맞춘다. Claude 데스크톱 앱처럼 패키지로 설치된 앱 안에서 %LOCALAPPDATA%에 쓰면 그 앱만 보는
// 사본에 들어가고, 설치 파일도 앱 밖에서 실행해야 파일 연결이 보인다(apps/screen-note/README.md). 실행 중인 앱은 파일을 잠근다.
function planExe(plan, install, productDir, env) {
  const check = plan.issues.find((item) => item.kind === "install" && item.label === install.label);
  if (!check) return;
  const label = install.label;
  if (install.via === "copy") {
    const from = join(productDir, install.sameAs);
    plan.manual.push(
      `${label}: 앱을 끈 뒤 Claude 데스크톱 앱 밖의 Git Bash에서 cp "${toBashPath(from)}" "${install.path.replace("%LOCALAPPDATA%", "$LOCALAPPDATA")}"`,
    );
  } else if (install.via === "installer") {
    // 설치 파일 자체가 오래됐으면 지금 있는 파일은 옛 버전이므로 경로를 안내하지 않는다. --apply 뒤에는 main이 다시 계산한다.
    const nsis = productBuilds(productDir, plan.product, env.platform).find((build) => build.kind === "nsis");
    const stale = nsis && plan.issues.some((item) => item.kind === "build" && item.label === nsis.label);
    const installer = nsis && !stale && readArtifact(productDir, nsis, env.probes);
    const where = installer ? installer.path : `${plan.product.dir}의 설치 파일(빌드 뒤 생김)`;
    plan.manual.push(`${label}: 앱을 끈 뒤 파일 탐색기에서 ${where}를 직접 실행합니다`);
  } else {
    plan.manual.push(`${label}: ${plan.product.dir}/README.md의 설치 방법을 따릅니다`);
  }
}

function toBashPath(path) {
  return path.replaceAll("\\", "/");
}

function printPlan(plan, platform) {
  const { product, result } = plan;
  const version = result.version ? ` 소스 ${result.version}` : "";
  const lines = [`${product.name} (${product.dir})${version}`];
  for (const check of plan.issues) lines.push(`  [${stateLabels[check.state]}] ${check.label}: ${check.detail}`);
  if (plan.steps.length > 0) {
    lines.push("  --apply가 할 일");
    for (const step of plan.steps) lines.push(`    - ${describeStep(step, product, platform)}`);
  }
  if (plan.manual.length > 0) {
    lines.push("  직접 할 일");
    for (const text of plan.manual) lines.push(`    - ${text}`);
  }
  if (plan.skipped.length > 0) {
    lines.push("  하지 않는 일");
    for (const text of plan.skipped) lines.push(`    - ${text}`);
  }
  console.log(lines.join("\n"));
}

function describeStep(step, product, platform) {
  if (step.type === "deps") return `의존성 설치: ${product.dir}에서 ${commandText(step.command, platform)}`;
  if (step.type === "build") {
    return `빌드: ${product.dir}에서 ${commandText(step.command, platform)}, 이어서 산출물마다 파일에서 읽은 버전과 SHA-256 확인`;
  }
  if (step.type === "mac") {
    return `Mac 설치: ${step.install.path}가 ${step.install.sameAs}와 다르면, 앱이 꺼져 있을 때 기존 앱을 `
      + `~/.for-me/app-backups/${product.id}에 zip으로 백업하고 휴지통으로 옮긴 뒤 같은 경로에 복사하고, `
      + "서명, 번들 내용, 앱 데이터 파일 해시를 설치 전후로 비교";
  }
  const targets = [...step.serials, ...(step.boot ? [`가상 기기 ${step.boot}(켜서 확인한 뒤 끔)`] : [])].join(", ");
  return `Android 설치: ${targets}에 소스와 버전이 다르면 ${step.install.apk}의 디버그 APK를 덮어쓰기 설치(adb install -r)하고, `
    + "설치 전후의 앱 데이터 파일 해시, 권한, 최초 설치 시각 비교";
}

// ---- Android 기기 조작

// 설치 전후를 비교할 기기 상태. dumpsys와 appops는 사용자(user)마다 항목을 내므로 모두 모아 비교한다.
// files는 run-as로 읽은 앱 데이터 파일의 md5이고, 디버그 빌드가 아니라서 읽지 못하면 null이다.
export function parseSnapshot({ dumpsys, appops, files }) {
  const unique = (values) => [...new Set(values)].sort();
  return {
    versionName: dumpsys.match(/versionName=(\S+)/)?.[1] ?? null,
    versionCode: dumpsys.match(/versionCode=(\d+)/)?.[1] ?? null,
    firstInstallTime: unique([...dumpsys.matchAll(/firstInstallTime=(.+)/g)].map((m) => m[1].trim())),
    permissions: unique([...dumpsys.matchAll(/^\s*([\w.]+): granted=(true|false)/gm)].map((m) => `${m[1]}=${m[2]}`)),
    appops: unique([...appops.matchAll(/^\s*([A-Z_]+): ([a-z]+)/gm)].map((m) => `${m[1]}=${m[2]}`)),
    files: files === null
      ? null
      : Object.fromEntries([...files.matchAll(/^([0-9a-f]{32})\s+(.+)$/gm)].map((m) => [m[2].trim().replace(/^\.\//, ""), m[1]])),
  };
}

// 업데이트 설치가 지키지 못한 것(changed)과 새로 생겼지만 잃은 것은 없는 것(added), 확인하지 못한 것(unverified).
export function compareSnapshots(before, after) {
  const changed = [];
  const added = [];
  const unverified = [];
  const listDiff = (name, a, b) => {
    const gone = a.filter((item) => !b.includes(item));
    const came = b.filter((item) => !a.includes(item));
    if (gone.length > 0 || came.length > 0) changed.push(`${name}: ${gone.join(", ") || "없음"} → ${came.join(", ") || "없음"}`);
  };
  listDiff("최초 설치 시각", before.firstInstallTime, after.firstInstallTime);
  listDiff("권한", before.permissions, after.permissions);
  listDiff("특수 권한(appops)", before.appops, after.appops);
  if (before.files === null || after.files === null) {
    unverified.push("앱 데이터 파일: run-as로 읽지 못함(디버그 빌드가 아니거나 기기 조회 실패)");
  } else {
    const files = compareFiles(before.files, after.files);
    changed.push(...files.changed);
    added.push(...files.added);
  }
  return { changed, added, unverified };
}

// 경로별 해시 두 묶음. 사라지거나 바뀐 파일은 보존 실패(changed), 새로 생긴 파일은 잃은 것이 없어 따로(added) 알린다.
export function compareFiles(before, after) {
  const changed = [];
  for (const [path, hash] of Object.entries(before)) {
    if (!(path in after)) changed.push(`파일 ${path}: 사라짐`);
    else if (after[path] !== hash) changed.push(`파일 ${path}: 내용이 바뀜`);
  }
  const added = Object.keys(after).filter((path) => !(path in before)).map((path) => `파일 ${path}`);
  return { changed, added };
}

export function adbShell(adb, serial, command, timeout = 30000) {
  return execFileSync(adb, ["-s", serial, "shell", command], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout });
}

export function snapshot(adb, serial, packageId) {
  const dumpsys = adbShell(adb, serial, `dumpsys package ${packageId}`);
  const appops = adbShell(adb, serial, `appops get ${packageId}`);
  let files = null;
  try {
    // 따옴표는 기기의 셸이 벗기고 find가 경로 패턴으로 받는다. cache와 code_cache는 시스템이 언제든 지울 수 있어 뺀다.
    const output = adbShell(
      adb,
      serial,
      `run-as ${packageId} find . -type f -not -path './cache/*' -not -path './code_cache/*' -exec md5sum {} +`,
    );
    if (!output.includes("run-as:")) files = output;
  } catch {
    files = null;
  }
  return parseSnapshot({ dumpsys, appops, files });
}

function deviceInfo(adb, serial) {
  const [model, release, sdk] = adbShell(adb, serial, "getprop ro.product.model; getprop ro.build.version.release; getprop ro.build.version.sdk")
    .split(/\r?\n/)
    .map((line) => line.trim());
  return `${model}, Android ${release}(API ${sdk})`;
}

function installedApkSha(adb, serial, packageId) {
  const path = adbShell(adb, serial, `pm path ${packageId}`).match(/^package:(.+base\.apk)\s*$/m)?.[1];
  if (!path) return null;
  return adbShell(adb, serial, `sha256sum '${path}'`).split(/\s+/)[0] || null;
}

// adb에 보이는 기기와 상태. offline처럼 아직 연결 중인 기기도 들어 있다.
function adbDeviceStates(adb) {
  const output = execFileSync(adb, ["devices"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 });
  return output.split(/\r?\n/).slice(1).map((line) => line.trim().split(/\s+/)).filter(([serial, state]) => serial && state);
}

function adbDevices(adb) {
  return adbDeviceStates(adb).filter(([, state]) => state === "device").map(([serial]) => serial);
}

// 가상 기기의 AVD 이름. 다른 프로그램이 같은 때 켠 가상 기기와 구분하는 데 쓴다.
function avdName(adb, serial) {
  try {
    return execFileSync(adb, ["-s", serial, "emu", "avd", "name"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 })
      .split(/\r?\n/)[0]
      .trim();
  } catch {
    return null;
  }
}

// adb 서버가 이미 떠 있는지. 떠 있지 않았으면 이 스크립트가 켠 것이므로 끝날 때 끈다.
function adbServerRunning() {
  return new Promise((done) => {
    const socket = connect({ host: "127.0.0.1", port: 5037 });
    const finish = (running) => {
      socket.destroy();
      done(running);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function listAvds(sdkRoot, platform) {
  const emulator = sdkRoot && join(sdkRoot, "emulator", platform === "win32" ? "emulator.exe" : "emulator");
  if (!emulator || !existsSync(emulator)) return { emulator: null, avds: [] };
  try {
    const output = execFileSync(emulator, ["-list-avds"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 30000 });
    return { emulator, avds: output.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("INFO")) };
  } catch {
    return { emulator, avds: [] };
  }
}

async function waitFor(what, timeoutMs, probe) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = probe();
    if (value) return value;
    await sleep(2000);
  }
  throw new Error(`${what}: ${Math.round(timeoutMs / 1000)}초 안에 끝나지 않음`);
}

// 이번 실행에서 켠 가상 기기 하나. 여러 제품이 같이 쓰고, 실행이 끝나면 이 스크립트가 끈다.
class Emulator {
  constructor(adb, emulatorPath) {
    this.adb = adb;
    this.emulatorPath = emulatorPath;
    this.serial = null;
    this.child = null;
    this.avd = null;
  }

  async boot(avd) {
    if (this.serial) {
      if (this.avd !== avd) throw new Error(`이미 ${this.avd}를 켰습니다`);
      return this.serial;
    }
    if (!this.emulatorPath) throw new Error("emulator를 찾지 못함");
    const before = new Set(adbDevices(this.adb));
    console.log(`\n가상 기기 ${avd}를 켭니다`);
    this.avd = avd;
    this.child = spawn(this.emulatorPath, ["-avd", avd, "-no-snapshot-save", "-no-boot-anim"], { stdio: "ignore" });
    this.serial = await waitFor("가상 기기 연결", 180000, () => {
      if (this.child.exitCode !== null) throw new Error(`emulator가 종료됨(코드 ${this.child.exitCode})`);
      return adbDevices(this.adb).find((serial) => serial.startsWith("emulator-") && !before.has(serial) && avdName(this.adb, serial) === avd);
    });
    await waitFor("가상 기기 부팅", 300000, () => {
      try {
        return adbShell(this.adb, this.serial, "getprop sys.boot_completed").trim() === "1";
      } catch {
        return false;
      }
    });
    return this.serial;
  }

  async shutdown() {
    if (!this.child) return;
    if (this.serial && this.child.exitCode === null) {
      try {
        execFileSync(this.adb, ["-s", this.serial, "emu", "kill"], { stdio: "ignore", timeout: 10000 });
      } catch {
        // 아래에서 프로세스가 끝났는지 다시 보고, 남았으면 이번에 띄운 프로세스만 끝낸다.
      }
    }
    const deadline = Date.now() + 60000;
    while (this.child.exitCode === null && Date.now() < deadline) await sleep(1000);
    if (this.child.exitCode === null) this.child.kill();
    console.log(`가상 기기 ${this.avd}를 껐습니다`);
    this.child = null;
    this.serial = null;
  }
}

// ---- --apply

function run(command, cwd, platform) {
  console.log(`\n$ ${commandText(command, platform)}   (${cwd})`);
  if (platform !== "win32") return spawnSync(programFor(command.program, platform), command.args, { cwd, stdio: "inherit" }).status === 0;
  // Windows의 gradlew.bat와 pnpm.cmd는 셸로만 실행된다. 명령은 제품 표의 고정값이라 그대로 이어 붙인다.
  // NoDefaultCurrentDirectoryInExePath가 켜진 셸은 현재 폴더의 gradlew.bat를 찾지 않으므로 경로를 붙인다.
  const program = command.program === "gradlew" ? `"${join(cwd, "gradlew.bat")}"` : command.program;
  return spawnSync([program, ...command.args].join(" "), { cwd, stdio: "inherit", shell: true }).status === 0;
}

export function findAapt(sdkRoot, platform) {
  const dir = sdkRoot && join(sdkRoot, "build-tools");
  if (!dir || !existsSync(dir)) return null;
  const exe = platform === "win32" ? "aapt.exe" : "aapt";
  const versions = readdirSync(dir).filter((name) => existsSync(join(dir, name, exe)));
  versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  return versions.length > 0 ? join(dir, versions[0], exe) : null;
}

function describeArtifact(productDir, build, ctx) {
  const artifact = readArtifact(productDir, build, ctx.probes);
  if (!artifact) return `${build.label}: 산출물 없음`;
  const hash = sha256(readFileSync(artifact.path));
  let version = artifact.version ?? "버전 없음";
  if (build.kind === "apk") {
    if (!ctx.aapt) version = `${version}(aapt를 찾지 못해 메타데이터 값)`;
    else {
      const badging = execFileSync(ctx.aapt, ["dump", "badging", artifact.path], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      const code = badging.match(/versionCode='(\d+)'/)?.[1];
      version = `${badging.match(/versionName='([^']+)'/)?.[1] ?? "?"}(${code ?? "?"})`;
    }
  }
  return `${build.label}: ${version}, ${relative(ctx.root, artifact.path).replaceAll("\\", "/")}, SHA-256 ${hash}`;
}

async function applyPlan(plan, ctx) {
  const { product } = plan;
  const productDir = join(ctx.root, product.dir);
  const report = [];
  let ok = true;
  console.log(`\n== ${product.name} (${product.dir})`);

  for (const step of plan.steps) {
    if (step.type === "deps" && !run(step.command, productDir, ctx.platform)) {
      report.push("의존성 설치 실패");
      return { ok: false, report };
    }
    if (step.type === "build") {
      if (!run(step.command, productDir, ctx.platform)) {
        report.push("빌드 실패");
        return { ok: false, report };
      }
      const after = checkProduct(ctx.root, product, ctx.probes, ctx.platform);
      for (const check of after.checks.filter((item) => item.kind === "build" && item.state !== "ok")) {
        // 점검은 수정 시각으로 판정하지만 Gradle은 입력 내용으로 판정한다. git pull처럼 시각만 바뀐 소스면
        // 빌드가 성공해도 산출물을 다시 쓰지 않으므로, 버전이 맞으면 실패가 아니라 그 사실을 알린다.
        if (check.cause === "source") {
          report.push(`${check.label}: 빌드는 성공했지만 산출물을 다시 쓰지 않음(입력 내용이 같다고 판단). 점검은 시각으로 판정해 오래됨으로 남음`);
          continue;
        }
        ok = false;
        report.push(`빌드 뒤에도 [${stateLabels[check.state]}] ${check.label}: ${check.detail}`);
      }
      for (const build of productBuilds(productDir, product, ctx.platform)) report.push(describeArtifact(productDir, build, ctx));
      if (!ok) return { ok, report };
    }
    if (step.type === "android") {
      const result = await applyAndroid(step, plan, productDir, ctx);
      ok &&= result.ok;
      report.push(...result.report);
    }
    if (step.type === "mac") {
      const result = applyMacApp(step, plan, productDir, ctx);
      ok &&= result.ok;
      report.push(...result.report);
    }
  }
  return { ok, report };
}

async function applyAndroid(step, plan, productDir, ctx) {
  const report = [];
  const serials = [...step.serials];
  if (step.boot) {
    try {
      serials.push(await ctx.emulator.boot(step.boot));
    } catch (failure) {
      report.push(`가상 기기 ${step.boot}: ${failure.message}`);
      return { ok: false, report };
    }
  }
  const source = plan.result.version;
  const apk = readArtifact(productDir, { kind: "apk", path: step.install.apk }, ctx.probes);
  if (!apk) return { ok: false, report: [`${step.install.apk}에 디버그 APK 없음`] };
  const apkHash = sha256(readFileSync(apk.path));
  let ok = true;
  for (const serial of serials) {
    const info = deviceInfo(ctx.adb, serial);
    const installed = ctx.probes.androidVersion(serial, step.install.packageId);
    if (!installed) {
      report.push(`${serial}(${info}): 앱이 없어 설치하지 않음`);
      continue;
    }
    if (installed === source && installedApkSha(ctx.adb, serial, step.install.packageId) === apkHash) {
      report.push(`${serial}(${info}): 이미 ${installed}, 디버그 APK와 같은 파일`);
      continue;
    }
    if (installed === source) {
      report.push(`${serial}(${info}): 이미 ${installed}라 설치하지 않음(디버그 APK와 다른 파일)`);
      continue;
    }
    const before = snapshot(ctx.adb, serial, step.install.packageId);
    console.log(`\n$ adb -s ${serial} install -r ${relative(ctx.root, apk.path).replaceAll("\\", "/")}`);
    const install = spawnSync(ctx.adb, ["-s", serial, "install", "-r", apk.path], { stdio: "inherit", timeout: 300000 });
    if (install.status !== 0) {
      // 서명이 다르면 실패한다. 데이터를 지우는 삭제 후 설치로 넘어가지 않는다.
      ok = false;
      report.push(`${serial}(${info}): 설치 실패. 기존 앱과 데이터는 그대로입니다`);
      continue;
    }
    const after = snapshot(ctx.adb, serial, step.install.packageId);
    const diff = compareSnapshots(before, after);
    const onDevice = installedApkSha(ctx.adb, serial, step.install.packageId);
    const sameFile = onDevice === apkHash ? "기기의 APK가 디버그 APK와 같은 파일" : `기기의 APK SHA-256 ${onDevice ?? "확인 못함"}`;
    report.push(`${serial}(${info}): ${before.versionName}(${before.versionCode}) → ${after.versionName}(${after.versionCode}), ${sameFile}`);
    if (diff.changed.length > 0) {
      ok = false;
      report.push(...diff.changed.map((text) => `  보존 실패: ${text}`));
    } else {
      const fileCount = before.files ? `앱 데이터 파일 ${Object.keys(before.files).length}개, ` : "";
      report.push(`  보존: ${fileCount}권한, 특수 권한, 최초 설치 시각(${after.firstInstallTime.join(", ")})이 설치 전과 같음`);
    }
    report.push(...diff.added.map((text) => `  새로 생김: ${text}`), ...diff.unverified.map((text) => `  미확인: ${text}`));
  }
  return { ok, report };
}

// ---- Mac 앱 설치본

// 폴더 안 파일의 상대 경로별 SHA-256. 링크는 따라가지 않고 가리키는 곳을 적는다. 폴더가 없으면 빈 묶음이다.
export function hashTree(dir) {
  const files = {};
  const visit = (path, rel) => {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) files[rel] = `링크 ${readlinkSync(path)}`;
    else if (stat.isDirectory()) for (const entry of readdirSync(path)) visit(join(path, entry), rel ? `${rel}/${entry}` : entry);
    else files[rel] = sha256(readFileSync(path));
  };
  if (existsSync(dir)) visit(dir, "");
  return files;
}

function sameFiles(a, b) {
  const paths = Object.keys(a);
  return paths.length === Object.keys(b).length && paths.every((path) => a[path] === b[path]);
}

// 앱 데이터 폴더들의 해시. 경로 앞에 설정의 폴더 표기를 붙여 폴더끼리 섞이지 않게 한다.
function snapshotAppData(folders) {
  const files = {};
  for (const folder of folders) {
    for (const [path, hash] of Object.entries(hashTree(expandPath(folder)))) files[`${folder}/${path}`] = hash;
  }
  return files;
}

// 운영체제 명령으로 하는 일. 테스트는 이 객체를 바꿔 끼운다. 실패하면 예외를 던진다.
export function macOps() {
  const options = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 300000 };
  return {
    // ps의 comm은 macOS에서 실행 파일의 전체 경로다.
    running(appPath) {
      const prefix = `${appPath}/Contents/MacOS/`;
      return execFileSync("ps", ["-axo", "comm="], options).split("\n").some((line) => line.trim().startsWith(prefix));
    },
    verifySignature(appPath) {
      return spawnSync("codesign", ["--verify", "--deep", "--strict", appPath], { stdio: "ignore", timeout: 120000 }).status === 0;
    },
    archive(appPath, zipPath) {
      execFileSync("ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", appPath, zipPath], options);
    },
    archivedSha(zipPath, entry) {
      return sha256(execFileSync("unzip", ["-p", zipPath, entry], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 30, timeout: 120000 }));
    },
    trash(path) {
      execFileSync("/usr/bin/trash", [path], options);
    },
    copy(from, to) {
      execFileSync("ditto", [from, to], options);
    },
  };
}

// 설치된 앱을 빌드한 앱으로 바꾼다. 앱이 실행 중이거나 백업을 확인하지 못하면 바꾸지 않는다. 기존 앱은 지우지 않고
// 백업 zip과 휴지통에 남긴다. 설치 전후 앱 데이터 파일이 사라지거나 바뀌면 보존 실패다.
export function applyMacApp(step, plan, productDir, ctx) {
  const { install } = step;
  const report = [];
  const stop = (text) => ({ ok: false, report: [...report, `${install.label}: ${text}`] });
  const target = expandPath(install.path);
  const build = join(productDir, install.sameAs);

  let built;
  try {
    built = readAppBundle(build, ctx.probes);
  } catch {
    return stop(`${install.sameAs}에 빌드한 앱이 없거나 Info.plist를 읽지 못해 바꾸지 않음`);
  }
  if (built.bundleId !== install.bundleId || built.version !== plan.result.version) {
    return stop(`빌드한 앱이 ${built.bundleId} ${built.version}라 바꾸지 않음(소스는 ${install.bundleId} ${plan.result.version})`);
  }
  if (!ctx.mac.verifySignature(build)) return stop("빌드한 앱의 서명 검사가 실패해 바꾸지 않음");
  if (!existsSync(target)) {
    report.push(`${install.label}: ${target}에 앱이 없어 새로 설치하지 않음`);
    return { ok: true, report };
  }
  let installed;
  try {
    installed = readAppBundle(target, ctx.probes);
  } catch {
    return stop(`${target}의 Info.plist를 읽지 못해 바꾸지 않음`);
  }
  if (installed.bundleId !== install.bundleId) return stop(`설치본의 번들 식별자가 ${installed.bundleId}라 바꾸지 않음`);
  const builtFiles = hashTree(build);
  if (sameFiles(builtFiles, hashTree(target))) {
    report.push(`${install.label}: 이미 ${installed.version}, 빌드한 앱과 번들 내용이 같음`);
    return { ok: true, report };
  }
  if (ctx.mac.running(target)) return stop("앱이 실행 중이라 바꾸지 않음. 앱을 끈 뒤 다시 실행합니다");

  const installedSha = sha256(readFileSync(installed.executable));
  const backupDir = join(ctx.backupRoot, plan.product.id);
  const zip = join(backupDir, `${basename(target, ".app")}-${installed.version}-${installedSha.slice(0, 8)}.zip`);
  const entry = `${basename(target)}/Contents/MacOS/${basename(installed.executable)}`;
  try {
    mkdirSync(backupDir, { recursive: true });
    // 같은 이름의 백업은 같은 실행 파일을 이미 담은 것이므로 다시 만들지 않고 아래에서 내용을 확인한다.
    if (!existsSync(zip)) ctx.mac.archive(target, zip);
    if (ctx.mac.archivedSha(zip, entry) !== installedSha) return stop(`백업 ${zip}의 실행 파일이 설치본과 달라 바꾸지 않음`);
  } catch (failure) {
    return stop(`백업 실패(${failure.message.split("\n")[0]})로 바꾸지 않음`);
  }
  report.push(`${install.label}: 기존 ${installed.version}(실행 파일 SHA-256 ${installedSha})을 ${zip}에 백업`);

  const dataBefore = snapshotAppData(install.data ?? []);
  try {
    ctx.mac.trash(target);
  } catch (failure) {
    return stop(`기존 앱을 휴지통으로 옮기지 못함(${failure.message.split("\n")[0]}). 설치본은 그대로입니다`);
  }
  if (existsSync(target)) return stop("휴지통으로 옮긴 뒤에도 기존 앱이 남아 바꾸지 않음");
  try {
    ctx.mac.copy(build, target);
  } catch (failure) {
    return stop(`복사 실패(${failure.message.split("\n")[0]}). 기존 앱은 휴지통과 ${zip}에 있습니다`);
  }

  let ok = true;
  const after = readAppBundle(target, ctx.probes);
  const afterSha = sha256(readFileSync(after.executable));
  report.push(`${install.label}: ${installed.version} → ${after.version}, 실행 파일 SHA-256 ${afterSha}`);
  if (!ctx.mac.verifySignature(target)) {
    ok = false;
    report.push("  설치본 서명 검사 실패");
  }
  if (!sameFiles(builtFiles, hashTree(target))) {
    ok = false;
    report.push(`  설치본 번들 내용이 ${install.sameAs}와 다름`);
  } else {
    report.push(`  서명 검사 통과, 번들 파일 ${Object.keys(builtFiles).length}개가 빌드한 앱과 같음`);
  }
  const diff = compareFiles(dataBefore, snapshotAppData(install.data ?? []));
  if (diff.changed.length > 0) {
    ok = false;
    report.push(...diff.changed.map((text) => `  보존 실패: ${text}`));
  } else {
    report.push(`  보존: 앱 데이터 파일 ${Object.keys(dataBefore).length}개의 SHA-256이 설치 전과 같음`);
  }
  report.push(...diff.added.map((text) => `  새로 생김: ${text}`));
  return { ok, report };
}

// ---- 실행

function parseArgs(args) {
  const parsed = { apply: false, avd: null, ids: [], error: null };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--apply") parsed.apply = true;
    else if (arg === "--avd" && args[i + 1] && !args[i + 1].startsWith("--")) parsed.avd = args[++i];
    else if (arg.startsWith("-")) parsed.error = `알 수 없는 인자: ${arg}`;
    else if (!products.some((product) => product.id === arg)) {
      parsed.error = `알 수 없는 제품: ${arg} (${products.map((product) => product.id).join(", ")})`;
    } else parsed.ids.push(arg);
  }
  return parsed;
}

async function main(args) {
  const options = parseArgs(args);
  if (options.error) {
    console.error(`${options.error}\n${usage}`);
    return 2;
  }
  const platform = process.platform;
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const sdkRoot = androidSdkRoot(platform);
  const adb = sdkRoot && join(sdkRoot, "platform-tools", adbName(platform));
  const adbWasRunning = adb ? await adbServerRunning() : true;
  const probes = systemProbes(platform);
  const { emulator: emulatorPath, avds } = listAvds(sdkRoot, platform);
  if (options.avd && !avds.includes(options.avd)) {
    console.error(`가상 기기 ${options.avd}가 없습니다 (${avds.join(", ") || "없음"})`);
    return 2;
  }

  const targets = options.ids.length > 0 ? products.filter((product) => options.ids.includes(product.id)) : products;
  const envFor = (product) => ({ platform, avds, avd: options.avd, probes, productDir: join(root, product.dir) });
  const plans = targets.map((product) => {
    const result = checkProduct(root, product, probes, platform);
    return planProduct(product, result, envFor(product));
  });
  const pending = plans.filter((plan) => plan.issues.length > 0);
  const ctx = {
    root,
    platform,
    probes,
    adb,
    aapt: findAapt(sdkRoot, platform),
    emulator: new Emulator(adb, emulatorPath),
    mac: macOps(),
    backupRoot: join(homedir(), ".for-me", "app-backups"),
  };

  let exitCode = 0;
  try {
    if (pending.length === 0) console.log("맞출 것이 없습니다.");
    for (const plan of pending) {
      console.log("");
      printPlan(plan, platform);
    }
    for (const plan of plans.filter((item) => options.ids.includes(item.product.id) && item.issues.length === 0)) {
      console.log(`\n${plan.product.name}: 맞출 것이 없습니다${plan.result.note ? ` (${plan.result.note})` : ""}`);
    }
    if (!options.apply) {
      if (pending.some((plan) => plan.steps.length > 0)) console.log("\n승인했다면 같은 인자에 --apply를 붙여 실행합니다.");
      return 0;
    }

    const summary = [];
    for (const plan of pending.filter((item) => item.steps.length > 0)) {
      const result = await applyPlan(plan, ctx);
      if (!result.ok) exitCode = 1;
      summary.push({ plan, result });
    }
    await ctx.emulator.shutdown();
    console.log(`\n== 결과 (${formatTime(Date.now())})`);
    for (const { plan, result } of summary) {
      const after = checkProduct(root, plan.product, probes, platform);
      // 빌드 전에 만든 직접 할 일은 그때의 산출물을 가리키므로, 적용 뒤의 점검 결과로 다시 계산한다.
      const remaining = planProduct(plan.product, after, envFor(plan.product));
      console.log(`\n${plan.product.name} (${plan.product.dir}) ${result.ok ? "완료" : "실패"}`);
      for (const line of result.report) console.log(`  ${line}`);
      for (const check of after.checks) console.log(`  [${stateLabels[check.state]}] ${check.label}: ${check.detail}`);
      for (const text of remaining.manual) console.log(`  직접 할 일: ${text}`);
    }
    for (const plan of pending.filter((item) => item.steps.length === 0)) {
      console.log(`\n${plan.product.name}: --apply가 할 일이 없습니다. 위의 직접 할 일을 봅니다`);
    }
  } finally {
    await ctx.emulator.shutdown();
    // 실행 전에 꺼져 있던 adb 서버는 끈다. 그 사이 다른 프로그램이 기기를 붙였으면 그쪽이 쓰고 있으므로 둔다.
    if (adb && !adbWasRunning) {
      try {
        if (adbDeviceStates(adb).length === 0) execFileSync(adb, ["kill-server"], { stdio: "ignore", timeout: 10000 });
        else console.log("\n다른 기기가 adb에 연결돼 있어 adb 서버를 그대로 둡니다");
      } catch {
        // adb 서버가 이미 꺼졌으면 할 일이 없다.
      }
    }
  }
  return exitCode;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}

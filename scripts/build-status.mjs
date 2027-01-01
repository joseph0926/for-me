#!/usr/bin/env node
// 제품마다 소스 버전을 빌드 산출물, 이 머신의 설치본, 의존성 설치 상태와 대조해 보여 준다.
// --docs는 Git으로 공유하는 문서의 현재 버전과 products에 등록하지 않은 apps/ 아래 앱 폴더만 보고,
// --staged를 더하면 작업 폴더 대신 커밋할 내용(Git 색인)에서 본다(.githooks/pre-commit).
// 읽기만 한다. 빌드, 설치, 삭제는 하지 않는다. 판정 기준과 한계는 docs/development.md의 "빌드와 설치본 점검"이 소유한다.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// 오늘의레퍼런스 캡처 폴더의 위치는 그 저장소(2026-12-03 for-me에서 비공개 저장소로 이전)가 정한다.
// 저장소가 없는 머신에서는 null이고, 그때는 그 제품을 점검하지 않으므로 쓰이지 않는다.
const todayRefCapturesDir = await import(new URL("../../today-ref/scripts/captures.ts", import.meta.url).href)
  .then((module) => module.capturesDir, () => null);

// 앱 README의 현재 상태 절 첫 문장. 한 플랫폼만 있는 앱이 쓰는 형식이다.
const currentVersionSentence = /현재 버전은 (\d+\.\d+\.\d+)입니다/;

// 빌드나 설치가 만드는 폴더는 소스의 수정 시각을 셀 때 뺀다.
const generatedDirs = new Set(["node_modules", "dist", "target", "build", ".gradle", ".kotlin", ".git"]);

// 대조 대상. 새 제품이나 산출물 경로가 생기면 여기에 더한다.
// builds의 kind: apk(output-metadata.json의 versionName), exe(실행 파일의 제품 버전), nsis(설치 파일 이름의 버전), dist(버전 없이 수정 시각만),
// app(macOS 앱 번들의 CFBundleShortVersionString과 실행 파일).
// os가 있는 항목은 그 운영체제에서만 점검한다. dir이 ../로 시작하면 이 저장소 옆의 다른 저장소이고, 없는 머신에서는 점검하지 않는다.
// installs의 kind: android(adb로 기기마다), exe(Windows 실행 파일), app(macOS 앱 번들. path의 ~는 홈 폴더).
// installs의 tauriBundleType: Tauri 설치 파일로 설치하는 제품에 둔다. 설치 파일이 실행 파일에 써 넣는 설치 형식이다(NSIS는 NSS).
// app의 bundleId는 앱 검색에서 같은 앱의 다른 사본을 찾는 데 쓴다. sameAs는 설치에 쓰는 빌드 결과의 번들이다.
// 아래 필드는 build-sync.mjs가 맞출 때만 쓴다. rebuild는 이 제품의 builds를 모두 다시 만드는 README의 명령,
// depsInstall은 pnpm 의존성을 다시 설치하는 명령이다(program의 gradlew는 운영체제에 맞는 래퍼로 바뀐다).
// android의 apk는 기기에 덮어쓰기 설치할 디버그 APK 폴더, exe의 via는 설치본을 맞추는 방식(copy: 빌드 결과 복사,
// installer: 설치 파일 실행)이다. app의 via가 replace면 build-sync가 기존 앱을 백업하고 sameAs로 바꾸며, data는 그 전후에
// 해시를 비교할 앱 데이터 폴더다. 이 필드가 없는 제품은 맞추는 방법을 README에서 찾도록 안내만 한다.
// docVersion은 사람이 쓰는 문서에서 현재 버전을 적는 한 곳이다(docs/development.md의 "문서의 현재 버전").
// 소스 버전과 다르면 오래됨, 그 문장을 찾지 못하면 없음이다. 문서는 Git으로 공유하므로 운영체제와 관계없이 점검한다.
export const products = [
  {
    id: "video",
    name: "장면",
    dir: "apps/video",
    version: { file: "android/build.gradle.kts", pattern: /val appVersion = "([^"]+)"/ },
    docVersion: { file: "README.md", pattern: currentVersionSentence },
    sources: ["android/src", "android/build.gradle.kts", "build.gradle.kts", "settings.gradle.kts", "gradle.properties", "gradle"],
    builds: [
      { label: "디버그 APK", kind: "apk", path: "android/build/outputs/apk/debug" },
      { label: "릴리스 APK", kind: "apk", path: "android/build/outputs/apk/release" },
    ],
    rebuild: gradle(":android:lintDebug", ":android:testDebugUnitTest", ":android:assembleDebug", ":android:assembleRelease"),
    installs: [{ kind: "android", packageId: "dev.forme.video", apk: "android/build/outputs/apk/debug" }],
  },
  {
    id: "video-windows",
    name: "장면 Windows",
    dir: "apps/video/windows",
    version: { file: "src-tauri/tauri.conf.json", jsonKey: "version" },
    docVersion: { file: "README.md", pattern: currentVersionSentence },
    os: "win32",
    // 재생기 DLL(src-tauri/vendor)은 Git에 없지만 설치 파일에 들어가므로 scripts의 고정 버전도 소스로 본다.
    sources: ["src", "src-tauri", "scripts", "index.html", "package.json", "pnpm-lock.yaml", "tsconfig.json", "vite.config.ts"],
    builds: [
      { label: "릴리스 실행 파일", kind: "exe", path: "src-tauri/target/release/video.exe" },
      { label: "설치 파일", kind: "nsis", path: "src-tauri/target/release/bundle/nsis" },
    ],
    rebuild: { program: "pnpm", args: ["tauri", "build"] },
    depsInstall: { program: "pnpm", args: ["install"] },
    installs: [
      {
        kind: "exe",
        label: "Windows 설치본",
        path: "%LOCALAPPDATA%/장면/video.exe",
        sameAs: "src-tauri/target/release/video.exe",
        tauriBundleType: "NSS",
        via: "installer",
      },
    ],
    pnpm: ["."],
  },
  {
    id: "music",
    name: "Trackfold",
    dir: "apps/music",
    version: { file: "android/build.gradle.kts", pattern: /val appVersion = "([^"]+)"/ },
    docVersion: { file: "README.md", pattern: currentVersionSentence },
    sources: ["android/src", "android/build.gradle.kts", "build.gradle.kts", "settings.gradle.kts", "gradle.properties", "gradle"],
    builds: [
      { label: "디버그 APK", kind: "apk", path: "android/build/outputs/apk/debug" },
      { label: "릴리스 APK", kind: "apk", path: "android/build/outputs/apk/release" },
    ],
    rebuild: gradle(":android:lintDebug", ":android:testDebugUnitTest", ":android:assembleDebug", ":android:assembleRelease"),
    installs: [{ kind: "android", packageId: "dev.forme.music", apk: "android/build/outputs/apk/debug" }],
  },
  {
    id: "gallery",
    name: "Stillfold",
    dir: "apps/gallery",
    version: { file: "android/build.gradle.kts", pattern: /val appVersion = "([^"]+)"/ },
    // 세 플랫폼의 현재 버전을 갤러리 README 한 문장에 함께 적는다.
    docVersion: { file: "README.md", pattern: /현재 버전은 Android (\d+\.\d+\.\d+)/ },
    sources: ["android/src", "android/build.gradle.kts", "build.gradle.kts", "settings.gradle.kts", "gradle.properties", "gradle"],
    builds: [
      { label: "디버그 APK", kind: "apk", path: "android/build/outputs/apk/debug" },
      { label: "릴리스 APK", kind: "apk", path: "android/build/outputs/apk/release" },
    ],
    rebuild: gradle(":android:lintDebug", ":android:testDebugUnitTest", ":android:assembleDebug", ":android:assembleRelease"),
    installs: [{ kind: "android", packageId: "dev.forme.gallery", apk: "android/build/outputs/apk/debug" }],
  },
  {
    id: "gallery-mac",
    name: "Stillfold Mac",
    dir: "apps/gallery",
    version: { file: "desktop/src-tauri/tauri.conf.json", jsonKey: "version" },
    docVersion: { file: "README.md", pattern: /현재 버전은 [^\n]*Mac (\d+\.\d+\.\d+)/ },
    os: "darwin",
    // 정렬과 전체 화면은 Android, Windows와 함께 쓰는 shared에서 가져와 빌드에 묶는다.
    sources: [
      "desktop/src",
      "desktop/index.html",
      "desktop/public",
      "desktop/package.json",
      "desktop/pnpm-lock.yaml",
      "desktop/tsconfig.json",
      "desktop/vite.config.ts",
      "desktop/scripts/build-mac.sh",
      "desktop/src-tauri/src",
      "desktop/src-tauri/capabilities",
      "desktop/src-tauri/icons",
      "desktop/src-tauri/build.rs",
      "desktop/src-tauri/Cargo.toml",
      "desktop/src-tauri/Cargo.lock",
      "desktop/src-tauri/tauri.conf.json",
      "desktop/src-tauri/rust-toolchain.toml",
      "shared",
    ],
    builds: [{ label: "릴리스 앱", kind: "app", path: "desktop/src-tauri/target.noindex/release/bundle/macos/Stillfold.app" }],
    // README의 Rust 테스트 뒤 서명 빌드. 타입 검사는 Tauri의 beforeBuildCommand(pnpm build)가 한다.
    rebuild: {
      program: "sh",
      args: ["-c", "cd desktop/src-tauri && cargo test --locked && cd .. && bash scripts/build-mac.sh"],
    },
    depsInstall: { program: "corepack", args: ["pnpm", "--dir", "desktop", "install", "--frozen-lockfile"] },
    installs: [
      {
        kind: "app",
        label: "Mac 설치본",
        path: "/Applications/Stillfold.app",
        bundleId: "dev.forme.gallery",
        sameAs: "desktop/src-tauri/target.noindex/release/bundle/macos/Stillfold.app",
        via: "replace",
        // 보관함(README의 데스크톱 절)과 웹 화면 저장소(작은 사본, 정렬과 보기 설정).
        data: ["~/Library/Application Support/dev.forme.gallery", "~/Library/WebKit/dev.forme.gallery"],
      },
    ],
    pnpm: ["desktop"],
  },
  {
    id: "gallery-windows",
    name: "Stillfold Windows",
    dir: "apps/gallery/windows",
    version: { file: "src-tauri/tauri.conf.json", jsonKey: "version" },
    docVersion: { file: "../README.md", pattern: /현재 버전은 [^\n]*Windows (\d+\.\d+\.\d+)/ },
    os: "win32",
    // 정렬은 Android, Mac과 함께 쓰는 ../shared에서 가져와 빌드에 묶는다.
    sources: ["src", "src-tauri", "../shared", "index.html", "package.json", "pnpm-lock.yaml", "tsconfig.json", "vite.config.ts"],
    builds: [
      { label: "릴리스 실행 파일", kind: "exe", path: "src-tauri/target/release/gallery.exe" },
      { label: "설치 파일", kind: "nsis", path: "src-tauri/target/release/bundle/nsis" },
    ],
    rebuild: { program: "pnpm", args: ["tauri", "build"] },
    depsInstall: { program: "pnpm", args: ["install"] },
    installs: [
      {
        kind: "exe",
        label: "Windows 설치본",
        path: "%LOCALAPPDATA%/Gallery/gallery.exe",
        sameAs: "src-tauri/target/release/gallery.exe",
        tauriBundleType: "NSS",
        via: "installer",
      },
    ],
    pnpm: ["."],
  },
  {
    id: "english",
    name: "Lineglow",
    dir: "apps/english",
    version: { file: "android/build.gradle.kts", pattern: /val appVersion = "([^"]+)"/ },
    docVersion: { file: "README.md", pattern: currentVersionSentence },
    sources: ["android/src", "android/build.gradle.kts", "build.gradle.kts", "settings.gradle.kts", "gradle.properties", "gradle"],
    builds: [
      { label: "디버그 APK", kind: "apk", path: "android/build/outputs/apk/debug" },
      { label: "릴리스 APK", kind: "apk", path: "android/build/outputs/apk/release" },
    ],
    rebuild: gradle(":android:lintDebug", ":android:testDebugUnitTest", ":android:check", ":android:assembleDebug", ":android:assembleRelease"),
    installs: [{ kind: "android", packageId: "dev.forme.english", apk: "android/build/outputs/apk/debug" }],
  },
  {
    id: "screen-gif",
    name: "screen-gif",
    dir: "apps/screen-gif",
    version: { file: "src-tauri/tauri.conf.json", jsonKey: "version" },
    sources: ["src", "src-tauri", "encoder", "Cargo.toml", "Cargo.lock", "index.html", "package.json", "pnpm-lock.yaml", "vite.config.ts"],
    builds: [{ label: "릴리스 실행 파일", kind: "exe", path: "target/release/screen-gif.exe", os: "win32" }],
    rebuild: { program: "pnpm", args: ["tauri", "build", "--no-bundle"] },
    depsInstall: { program: "pnpm", args: ["install"] },
    installs: [
      {
        kind: "exe",
        label: "Windows 설치본",
        path: "%LOCALAPPDATA%/Programs/screen-gif/screen-gif.exe",
        sameAs: "target/release/screen-gif.exe",
        via: "copy",
        os: "win32",
      },
      {
        kind: "app",
        label: "Mac 설치본",
        path: "/Applications/screen-gif.app",
        bundleId: "dev.forme.screengif",
        sameAs: "target/release/bundle/macos/screen-gif.app",
        os: "darwin",
      },
    ],
    pnpm: ["."],
  },
  {
    id: "screen-note",
    name: "Screen Note",
    dir: "apps/screen-note",
    version: { file: "src-tauri/tauri.conf.json", jsonKey: "version" },
    sources: ["src", "src-tauri", "index.html", "package.json", "pnpm-lock.yaml", "vite.config.ts"],
    builds: [
      { label: "릴리스 실행 파일", kind: "exe", path: "src-tauri/target/release/screen-note.exe", os: "win32" },
      { label: "설치 파일", kind: "nsis", path: "src-tauri/target/release/bundle/nsis", os: "win32" },
    ],
    rebuild: { program: "corepack", args: ["pnpm", "tauri", "build", "--bundles", "nsis", "--", "--locked"] },
    depsInstall: { program: "corepack", args: ["pnpm", "install", "--frozen-lockfile"] },
    installs: [
      {
        kind: "exe",
        label: "Windows 설치본",
        path: "%LOCALAPPDATA%/Screen Note/screen-note.exe",
        sameAs: "src-tauri/target/release/screen-note.exe",
        tauriBundleType: "NSS",
        via: "installer",
        os: "win32",
      },
      {
        kind: "app",
        label: "Mac 설치본",
        path: "/Applications/Screen Note.app",
        bundleId: "dev.forme.screennote",
        sameAs: "src-tauri/target/release/bundle/macos/Screen Note.app",
        os: "darwin",
      },
    ],
    pnpm: ["."],
  },
  {
    id: "today-ref",
    name: "오늘의레퍼런스",
    dir: "../today-ref",
    builds: todayRefBuilds,
    pnpm: ["."],
  },
  {
    id: "image-compare",
    name: "그림 비교",
    dir: "apps/image-compare",
    version: { file: "package.json", jsonKey: "version" },
    docVersion: { file: "README.md", pattern: currentVersionSentence },
    sources: ["src", "scripts", "index.html", "package.json", "pnpm-lock.yaml", "tsconfig.json", "vite.config.ts", "pretendard-license.txt"],
    builds: [{ label: "단독 HTML", kind: "dist", path: "dist" }],
    rebuild: { program: "pnpm", args: ["run", "build"] },
    depsInstall: { program: "pnpm", args: ["install", "--frozen-lockfile"] },
    pnpm: ["."],
  },
  {
    id: "journal",
    name: "사용과 개발 기록",
    dir: "apps/journal",
    version: { file: "package.json", jsonKey: "version" },
    note: "소스를 바로 실행해 빌드 산출물과 설치본이 없습니다",
  },
  {
    id: "remote-guide",
    name: "폰 원격 설정 가이드",
    dir: "apps/remote-guide",
    version: { file: "package.json", jsonKey: "version" },
    note: "개발 서버(pnpm dev)로 열어 빌드 산출물과 설치본이 없습니다",
    depsInstall: { program: "pnpm", args: ["install"] },
    pnpm: ["."],
  },
  {
    id: "termkeys",
    name: "TermKeys",
    dir: "apps/termkeys",
    version: { file: "Info.plist", pattern: /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/ },
    os: "darwin",
    installs: [
      {
        kind: "app",
        label: "Mac 설치본",
        path: "~/Applications/TermKeys.app",
        bundleId: "dev.for-me.termkeys",
        sameAs: "build/TermKeys.app",
      },
    ],
  },
];

// Android 앱 README의 자동 검사 명령. 데몬을 남기지 않도록 --no-daemon으로 실행한다.
function gradle(...tasks) {
  return { program: "gradlew", args: ["--no-daemon", ...tasks] };
}

// 갤러리는 주제 파일을 빌드에 묶으므로 topic.ts와 topics/도 갤러리의 소스로 본다.
function todayRefBuilds(productDir) {
  const packageSources = ["src", "index.html", "package.json", "vite.config.ts"];
  const builds = [
    {
      label: "갤러리",
      kind: "dist",
      path: "gallery/dist",
      sources: [...packageSources.map((s) => `gallery/${s}`), "topic.ts", "topics", todayRefCapturesDir(productDir)],
    },
    { label: "템플릿", kind: "dist", path: "template/dist", sources: [...packageSources, "public"].map((s) => `template/${s}`) },
  ];
  const worksDir = join(productDir, "works");
  const works = existsSync(worksDir) ? readdirSync(worksDir, { withFileTypes: true }).filter((e) => e.isDirectory()) : [];
  for (const work of works) {
    const base = `works/${work.name}`;
    // 보관한 작품의 예전 폴더에는 node_modules나 dist만 남을 수 있다.
    if (!lstatSync(join(productDir, base, "package.json"), { throwIfNoEntry: false })?.isFile()) continue;
    builds.push({ label: `완성작 ${work.name}`, kind: "dist", path: `${base}/dist`, sources: [...packageSources, "public"].map((s) => `${base}/${s}`) });
  }
  return builds;
}

// 저장소의 고정 입력은 링크를 따라가서 다른 파일의 내용을 읽지 않는다.
function readProjectText(path) {
  if (realpathSync(path) !== path) throw new Error(`링크된 점검 파일입니다: ${basename(path)}`);
  return readFileSync(path, "utf8");
}

export function readSourceVersion(productDir, spec) {
  const file = join(productDir, spec.file);
  if (!existsSync(file)) return null;
  return versionIn(readProjectText(file), spec);
}

// 파일 내용에서 버전 선언이나 문서의 현재 버전 문장을 찾는다. 파일이 없으면(text가 null) null이다.
export function versionIn(text, spec) {
  if (text === null) return null;
  if (spec.jsonKey) return JSON.parse(text)[spec.jsonKey] ?? null;
  return text.match(spec.pattern)?.[1] ?? null;
}

// 소스 경로 중 가장 최근에 수정한 파일. 없는 경로는 건너뛴다.
export function newestSource(productDir, sourcePaths) {
  let newest = null;
  const visit = (path) => {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      for (const entry of readdirSync(path)) {
        if (!generatedDirs.has(entry) && !entry.startsWith(".env")) visit(join(path, entry));
      }
    } else if (!newest || stat.mtimeMs > newest.mtimeMs) {
      newest = { path: relative(productDir, path).replaceAll("\\", "/"), mtimeMs: stat.mtimeMs };
    }
  };
  for (const source of sourcePaths) {
    const path = resolve(productDir, source);
    if (!existsSync(path)) continue;
    const physical = realpathSync(path);
    // 외부 캡처 폴더는 설정이 고른 루트다. 그 안의 파일과 폴더 링크는 visit에서 건너뛴다.
    if (isAbsolute(source) || physical === path) visit(physical);
  }
  return newest;
}

export function parseDumpsysVersion(output) {
  return output.match(/versionName=(\S+)/)?.[1] ?? null;
}

export function parseAdbDevices(output) {
  return output
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter(([serial, state]) => serial && state === "device")
    .map(([serial]) => serial);
}

// 설치 파일 이름의 버전("Screen Note_0.6.0_x64-setup.exe")과 수정 시각으로 가장 최근 설치 파일을 고른다.
function newestInstaller(dir) {
  if (!existsSync(dir)) return null;
  const installers = readdirSync(dir)
    .map((name) => ({ name, version: name.match(/_(\d+\.\d+\.\d+)_[^_]+-setup\.exe$/)?.[1] }))
    .filter((item) => item.version)
    .map((item) => ({ ...item, path: join(dir, item.name), mtimeMs: statSync(join(dir, item.name)).mtimeMs }));
  installers.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return installers[0] ?? null;
}

// 산출물의 위치, 버전과 만든 시각. 산출물이 없으면 null.
export function readArtifact(productDir, build, probes) {
  const path = join(productDir, build.path);
  if (build.kind === "nsis") {
    const installer = newestInstaller(path);
    return installer && { path: installer.path, version: installer.version, mtimeMs: installer.mtimeMs };
  }
  if (build.kind === "apk") {
    const metadataFile = join(path, "output-metadata.json");
    if (!existsSync(metadataFile)) return null;
    const metadata = JSON.parse(readProjectText(metadataFile));
    const element = metadata.elements?.[0];
    const name = element?.outputFile;
    if (typeof name !== "string" || basename(name) !== name || !name.endsWith(".apk") || name.startsWith(".env")) return null;
    const apk = join(path, name);
    if (!existsSync(apk)) return null;
    return { path: apk, version: element.versionName ?? null, mtimeMs: statSync(apk).mtimeMs };
  }
  if (!existsSync(path)) return null;
  if (build.kind === "app") {
    try {
      const bundle = readAppBundle(path, probes);
      return { path: bundle.executable, version: bundle.version, mtimeMs: bundle.mtimeMs };
    } catch {
      return null;
    }
  }
  if (build.kind === "dist") {
    const index = join(path, "index.html");
    const stat = statSync(index, { throwIfNoEntry: false });
    return stat?.isFile() ? { path: index, version: null, mtimeMs: stat.mtimeMs } : null;
  }
  return { path, version: probes.exeVersion(path), mtimeMs: statSync(path).mtimeMs };
}

export function checkBuild(productDir, build, sourceVersion, productSources, probes) {
  const artifact = readArtifact(productDir, build, probes);
  if (!artifact) return { label: build.label, state: "missing", detail: `${build.path}에 산출물 없음` };
  const built = `${formatTime(artifact.mtimeMs)} 빌드`;
  if (sourceVersion && artifact.version && artifact.version !== sourceVersion) {
    return { label: build.label, state: "old", cause: "version", detail: `${artifact.version}, 소스는 ${sourceVersion} (${built})` };
  }
  const changed = newestSource(productDir, build.sources ?? productSources);
  if (changed && changed.mtimeMs > artifact.mtimeMs) {
    return {
      label: build.label,
      state: "old",
      cause: "source",
      detail: `빌드 뒤 소스가 바뀜: ${changed.path} ${formatTime(changed.mtimeMs)} (${built})`,
    };
  }
  if (build.kind !== "dist" && !sourceVersion) {
    return { label: build.label, state: "unchecked", detail: `소스 버전을 읽지 못함 (${built})` };
  }
  const version = artifact.version ? `${artifact.version}, ` : "";
  return { label: build.label, state: "ok", detail: `${version}${built}, 그 뒤 소스 변경 없음` };
}

function checkExeInstall(productDir, install, sourceVersion, probes) {
  const path = expandPath(install.path);
  if (!path) return [{ label: install.label, state: "unchecked", detail: `${install.path}의 환경 변수를 읽지 못함` }];
  if (!existsSync(path)) return [{ label: install.label, state: "missing", detail: `${path}에 설치본 없음` }];
  const version = probes.exeVersion(path);
  const installed = `${formatTime(statSync(path).mtimeMs)} 파일`;
  if (sourceVersion && version !== sourceVersion) {
    return [{ label: install.label, state: "old", cause: "version", detail: `${version ?? "버전 정보 없음"}, 소스는 ${sourceVersion} (${installed})` }];
  }
  const build = join(productDir, install.sameAs);
  if (existsSync(build) && sha256(expectedInstall(build, install.tauriBundleType)) !== sha256(readFileSync(path))) {
    return [{
      label: install.label,
      state: "old",
      cause: "content",
      detail: `${version}이지만 ${install.sameAs}와 내용이 다름 (${installed}, 빌드 ${formatTime(statSync(build).mtimeMs)})`,
    }];
  }
  if (!sourceVersion) return [{ label: install.label, state: "unchecked", detail: `소스 버전을 읽지 못함 (${installed})` }];
  const sameBuild = install.tauriBundleType
    ? `${install.sameAs}와 설치 형식 표시(${install.tauriBundleType})만 다른 같은 빌드`
    : `${install.sameAs}와 같은 파일`;
  const same = existsSync(build) ? `, ${sameBuild}` : "";
  return [{ label: install.label, state: "ok", detail: `${version} (${installed})${same}` }];
}

// Tauri 실행 파일에는 "__TAURI_BUNDLE_TYPE_VAR_UNK"가 들어 있고, 설치 파일을 만들 때 끝 세 글자를
// 설치 형식(NSIS는 NSS)으로 바꾼 사본을 담는다(tauri-utils의 platform.rs). 설치본과 비교할 때는 빌드 결과에도
// 같은 표시를 써 넣는다. 표시를 찾지 못하면 빌드 결과를 그대로 돌려줘 다른 파일로 판정되게 한다.
const tauriBundleMarker = Buffer.from("__TAURI_BUNDLE_TYPE_VAR_UNK", "latin1");

function expectedInstall(buildPath, tauriBundleType) {
  const content = readFileSync(buildPath);
  if (!tauriBundleType) return content;
  const at = content.indexOf(tauriBundleMarker);
  if (at < 0) return content;
  const typeOffset = at + tauriBundleMarker.length - 3;
  content.write(tauriBundleType, typeOffset, 3, "latin1");
  return content;
}

// macOS 앱 번들 설치본. 번들 정보를 소스 버전과, 실행 파일을 빌드 결과와 대조하고, 앱 검색에 같은 앱의
// 다른 사본이 없는지 본다(docs/development.md의 macOS 앱 설치본 관리).
function checkAppInstall(productDir, install, sourceVersion, probes) {
  const path = expandPath(install.path);
  const build = join(productDir, install.sameAs);
  if (!existsSync(path)) return [checkMovedApp(install, path, build, probes)];
  return [checkAppBundle(install, path, build, sourceVersion, probes), checkAppSearch(install, path, build, probes)];
}

// 설치 경로에 앱이 없을 때 같은 번들 식별자의 앱이 다른 곳에 있으면, 앱 이름이 바뀌었거나(2026-12-14 Agent Workspace가
// Linemark로) 옮겨진 설치본이라 설치하지 않은 머신과 구분해 오래됨으로 알린다. 빌드 결과 번들은 설치본이 아니라 뺀다.
function checkMovedApp(install, path, build, probes) {
  const label = install.label;
  let found = [];
  try {
    found = probes.spotlight(install.bundleId);
  } catch {
    // 앱 검색을 못 하면 설치 경로만으로 판정한다.
  }
  // 지운 직후에는 색인에 설치 경로가 남아 있을 수 있어 그 경로도 뺀다.
  const notCopies = new Set([build, path].map((item) => item.normalize("NFC")));
  const elsewhere = found.filter((candidate) => !notCopies.has(candidate.normalize("NFC")));
  if (elsewhere.length === 0) return { label, state: "missing", detail: `${path}에 설치본 없음` };
  return {
    label,
    state: "old",
    cause: "elsewhere",
    detail: `${path}에 없고 같은 앱이 다른 곳에 있음(이름이 바뀌었거나 옮겨진 설치본): ${elsewhere.join(", ")}`,
  };
}

function checkAppBundle(install, path, build, sourceVersion, probes) {
  const label = install.label;
  let installed;
  try {
    installed = readAppBundle(path, probes);
  } catch {
    return { label, state: "unchecked", detail: `${path}의 Info.plist를 읽지 못함` };
  }
  const time = `${formatTime(installed.mtimeMs)} 파일`;
  if (installed.bundleId !== install.bundleId) {
    return { label, state: "old", cause: "content", detail: `번들 식별자가 ${installed.bundleId ?? "없음"}, ${install.bundleId}가 아님 (${path})` };
  }
  if (sourceVersion && installed.version !== sourceVersion) {
    return { label, state: "old", cause: "version", detail: `${installed.version ?? "버전 정보 없음"}, 소스는 ${sourceVersion} (${time})` };
  }
  let same = "";
  if (existsSync(build)) {
    let built;
    try {
      built = readAppBundle(build, probes);
    } catch {
      return { label, state: "unchecked", detail: `${install.sameAs}의 Info.plist를 읽지 못함 (${time})` };
    }
    if (sha256(readFileSync(built.executable)) !== sha256(readFileSync(installed.executable))) {
      return {
        label,
        state: "old",
        cause: "content",
        detail: `${installed.version}이지만 ${install.sameAs}와 실행 파일이 다름 (${time}, 빌드 ${formatTime(built.mtimeMs)})`,
      };
    }
    same = `, ${install.sameAs}와 같은 실행 파일`;
  }
  if (!sourceVersion) return { label, state: "unchecked", detail: `소스 버전을 읽지 못함 (${time})` };
  return { label, state: "ok", detail: `${installed.version} (${time})${same}` };
}

// 번들의 식별자, 버전과 실행 파일. 실행 파일 이름은 번들 밖을 가리키지 않는 파일 이름이어야 한다.
export function readAppBundle(appPath, probes) {
  const info = probes.appInfo(appPath);
  const name = info.executable;
  if (typeof name !== "string" || name === "" || basename(name) !== name) throw new Error(`실행 파일 이름이 잘못됨: ${name}`);
  const executable = join(appPath, "Contents", "MacOS", name);
  return { bundleId: info.bundleId, version: info.version, executable, mtimeMs: statSync(executable).mtimeMs };
}

// 앱 검색(Spotlight)에 설치본 한 곳만 나와야 한다. 빌드 결과가 .noindex 밖에 있으면 색인 전이라도 사본으로 센다.
function checkAppSearch(install, path, build, probes) {
  const label = "앱 검색";
  let found;
  try {
    found = probes.spotlight(install.bundleId);
  } catch {
    return { label, state: "unchecked", detail: `${install.bundleId} 앱 검색 조회 실패` };
  }
  // Spotlight가 한글을 자모로 나눠 반환할 수 있어 경로를 비교할 때만 같은 형태로 맞춘다.
  const installedPath = path.normalize("NFC");
  const matchesInstall = (candidate) => candidate.normalize("NFC") === installedPath;
  const copies = found.filter((candidate) => !matchesInstall(candidate));
  const buildIndexed = existsSync(build) && !build.split(sep).some((part) => part.endsWith(".noindex"));
  if (buildIndexed && !copies.some((copy) => copy.normalize("NFC") === build.normalize("NFC"))) copies.push(build);
  if (copies.length > 0) {
    return { label, state: "old", cause: "duplicate", detail: `설치본 밖에 같은 앱 ${copies.length}개: ${copies.join(", ")}` };
  }
  if (!found.some(matchesInstall)) return { label, state: "unchecked", detail: "검색 결과에 설치본이 없음. 색인 반영 전이거나 Spotlight가 꺼져 있음" };
  return { label, state: "ok", detail: "설치본 한 곳만 나옴" };
}

export const noAndroidDevice = "연결된 기기나 가상 기기 없음";

function checkAndroidInstall(install, sourceVersion, probes) {
  let devices;
  try {
    devices = probes.androidDevices();
  } catch {
    return [{ label: "Android 기기", state: "unchecked", detail: "adb 기기 목록 조회 실패" }];
  }
  if (devices === null) return [{ label: "Android 기기", state: "unchecked", detail: "adb를 찾지 못함" }];
  if (devices.length === 0) return [{ label: "Android 기기", state: "unchecked", detail: noAndroidDevice }];
  return devices.map((serial) => {
    const label = `기기 ${serial}`;
    let version;
    try {
      version = probes.androidVersion(serial, install.packageId);
    } catch {
      return { label, serial, state: "unchecked", detail: `${install.packageId} 설치 버전 조회 실패` };
    }
    if (!version) return { label, serial, state: "missing", detail: `${install.packageId} 설치 안 됨` };
    if (!sourceVersion) return { label, serial, state: "unchecked", detail: `설치 버전 ${version}, 소스 버전을 읽지 못함` };
    if (version !== sourceVersion) return { label, serial, state: "old", cause: "version", detail: `${version}, 소스는 ${sourceVersion}` };
    return { label, serial, state: "ok", detail: version };
  });
}

// pnpm은 설치를 마칠 때 pnpm-lock.yaml과 설치한 상태의 사본 node_modules/.pnpm/lock.yaml을 함께 쓰는데,
// 쓰는 순서가 정해져 있지 않아 lockfile이 몇 ms 늦을 수 있다(2026-11-30 today-ref에서 2ms). 두 파일은 내용도
// 달라(다른 운영체제용 선택 의존성 등) 내용으로 비교할 수 없으므로, 이 시간 안의 차이는 같은 설치로 본다.
const sameInstallMs = 5000;

// 마지막 설치 뒤에 lockfile이 바뀌었으면(git pull 등) 다시 설치해야 한다.
export function checkPnpmInstall(productDir, folder) {
  const label = folder === "." ? "의존성" : `의존성 ${folder}`;
  const lockfile = join(productDir, folder, "pnpm-lock.yaml");
  const installed = join(productDir, folder, "node_modules", ".pnpm", "lock.yaml");
  if (!existsSync(lockfile)) return { label, state: "unchecked", detail: "pnpm-lock.yaml 없음" };
  if (!existsSync(installed)) return { label, state: "missing", detail: "pnpm install을 하지 않음" };
  const lockStat = statSync(lockfile);
  const lockTime = lockStat.mtimeMs;
  const installTime = statSync(installed).mtimeMs;
  if (lockTime - installTime <= sameInstallMs) {
    return { label, state: "ok", detail: `${formatTime(installTime)} 설치, 그 뒤 lockfile 변경 없음` };
  }
  if (pnpmProvedLockfile(join(productDir, folder), lockfile, lockStat)) {
    return { label, state: "ok", detail: `${formatTime(installTime)} 설치, pnpm이 지금 lockfile(${formatTime(lockTime)})로 설치 상태를 확인함` };
  }
  return { label, state: "old", cause: "lockfile", detail: `마지막 설치(${formatTime(installTime)}) 뒤 pnpm-lock.yaml이 바뀜(${formatTime(lockTime)})` };
}

// pnpm은 설치할 것이 없으면 node_modules/.pnpm/lock.yaml을 다시 쓰지 않아서, lockfile에서 pnpm 자체 항목만 바뀐 뒤에는
// 설치를 다시 해도 위의 시각 비교가 오래됨으로 남는다(2026-12-12 Windows 갤러리, pnpm 12.21.0). pnpm은 설치 상태를
// 확인할 때마다(설치, 설치할 것이 없는 설치, 스크립트 실행 전 확인) 그때 본 lockfile의 수정 시각과 크기를 상태 파일의
// validation.files에 남기므로(pnpm/pnpm#17030), 그 기록이 지금 lockfile과 같으면 pnpm이 이 lockfile로 확인한 설치다.
// 이 기록을 남기지 않는 pnpm이거나 상태 파일을 읽지 못하면 확인한 것으로 보지 않는다.
function pnpmProvedLockfile(projectDir, lockfile, lockStat) {
  let state;
  try {
    state = JSON.parse(readFileSync(join(projectDir, "node_modules", ".pnpm-workspace-state-v1.json"), "utf8"));
  } catch {
    return false;
  }
  const files = state?.validation?.files;
  if (files === null || typeof files !== "object") return false;
  // 기록의 경로는 pnpm이 실행된 절대 경로다. relative는 Windows의 대소문자 차이를 같은 경로로 본다.
  const proven = Object.entries(files).find(([path]) => relative(path, lockfile) === "")?.[1];
  if (typeof proven?.mtimeNs !== "number" || typeof proven?.size !== "number") return false;
  // mtimeNs는 JSON 숫자라 100ns 단위가 반올림돼 있다. 1ms 안이면 같은 시각으로 본다.
  return proven.size === lockStat.size && Math.abs(proven.mtimeNs / 1e6 - lockStat.mtimeMs) < 1;
}

// 문서가 적은 현재 버전을 소스 버전과 대조한다. 문장이 없어지면 대조할 곳이 사라진 것이라 없음으로 알린다.
export function checkDocVersion(productDir, spec, sourceVersion) {
  return docVersionResult(spec, readSourceVersion(productDir, spec), sourceVersion);
}

function docVersionResult(spec, documented, sourceVersion) {
  const label = `문서 현재 버전(${spec.file.replace(/^(\.\.\/)+/, "")})`;
  if (!documented) return { label, state: "missing", detail: `${spec.file}에서 현재 버전 문장을 찾지 못함` };
  if (!sourceVersion) return { label, state: "unchecked", detail: `문서 ${documented}, 소스 버전을 읽지 못함` };
  if (documented !== sourceVersion) return { label, state: "old", cause: "version", detail: `문서는 ${documented}, 소스는 ${sourceVersion}` };
  return { label, state: "ok", detail: `${documented}, 소스와 같음` };
}

export function checkProduct(root, product, probes, platform = process.platform) {
  const productDir = join(realpathSync(root), product.dir);
  const result = { id: product.id, name: product.name, dir: product.dir, version: null, checks: [], note: product.note ?? null };
  if (product.dir.startsWith("../") && !existsSync(productDir)) {
    result.note = "이 머신에 저장소가 없어 점검하지 않습니다";
    return result;
  }
  if (product.version) result.version = readSourceVersion(productDir, product.version);
  if (product.docVersion) {
    result.checks.push({ kind: "docs", ...checkDocVersion(productDir, product.docVersion, result.version) });
  }
  if (product.os && product.os !== platform) {
    result.note = `${osName(product.os)} 전용이라 이 머신에서 점검하지 않습니다`;
    return result;
  }
  const builds = typeof product.builds === "function" ? product.builds(productDir) : (product.builds ?? []);
  // kind는 점검 대상(build 산출물, install 설치본, deps 의존성, docs 문서의 현재 버전)이다. --json을 읽는 쪽이 대상별로 고를 수 있게 남긴다.
  for (const build of builds) {
    if (build.os && build.os !== platform) continue;
    result.checks.push({ kind: "build", ...checkBuild(productDir, build, result.version, product.sources ?? [], probes) });
  }
  for (const install of product.installs ?? []) {
    if (install.os && install.os !== platform) continue;
    const checks = install.kind === "android"
      ? checkAndroidInstall(install, result.version, probes)
      : install.kind === "app"
        ? checkAppInstall(productDir, install, result.version, probes)
        : checkExeInstall(productDir, install, result.version, probes);
    result.checks.push(...checks.map((check) => ({ kind: "install", ...check })));
  }
  for (const folder of product.pnpm ?? []) result.checks.push({ kind: "deps", ...checkPnpmInstall(productDir, folder) });
  return result;
}

// 문서의 현재 버전만 대조한다. readText는 저장소 루트 기준 경로(/ 구분)의 내용을, 없으면 null을 돌려준다.
// 작업 폴더 대신 커밋할 내용을 읽게 바꿀 수 있다. 옆 저장소의 제품은 이 저장소의 커밋과 관계없어 뺀다.
export function checkDocVersions(productList, readText) {
  return productList
    .filter((product) => product.docVersion && product.version && !product.dir.startsWith("../"))
    .map((product) => {
      const version = versionIn(readText(posix.join(product.dir, product.version.file)), product.version);
      const documented = versionIn(readText(posix.join(product.dir, product.docVersion.file)), product.docVersion);
      const check = { kind: "docs", ...docVersionResult(product.docVersion, documented, version) };
      return { id: product.id, name: product.name, dir: product.dir, version, checks: [check], note: null };
    });
}

// apps/ 아래 앱 폴더 가운데 products에 없는 것. 등록하지 않은 앱은 모든 점검에서 빠지므로 커밋 전에 알린다.
// 한 앱의 플랫폼 하위 폴더(apps/gallery/windows)는 그 앱 폴더로 센다.
export function unregisteredApps(productList, appFolders) {
  const registered = new Set(
    productList.map((product) => product.dir.split("/")).filter(([top]) => top === "apps").map(([, app]) => app),
  );
  return [...new Set(appFolders)].filter((app) => !registered.has(app)).sort();
}

function workingAppFolders(root) {
  const apps = join(root, "apps");
  if (!existsSync(apps)) return [];
  return readdirSync(apps, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name);
}

// Git 색인에 파일이 있는 앱 폴더. 빈 폴더나 Git에서 제외한 파일만 남은 폴더는 커밋되지 않으므로 세지 않는다.
function stagedAppFolders(root) {
  const output = execFileSync("git", ["ls-files", "--cached", "-z", "--", "apps"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  return output.split("\0").map((path) => path.split("/")).filter((parts) => parts.length > 2).map((parts) => parts[1]);
}

function workingTreeReader(root) {
  const physicalRoot = realpathSync(root);
  return (path) => {
    const file = join(physicalRoot, path);
    return existsSync(file) ? readProjectText(file) : null;
  };
}

// Git 색인의 내용. 색인에 없는 파일이면 null이다.
function stagedReader(root) {
  return (path) => {
    try {
      return execFileSync("git", ["show", `:${path}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return null;
    }
  };
}

export function checkNodeVersion(root, runningVersion = process.versions.node) {
  const file = join(realpathSync(root), ".node-version");
  if (!existsSync(file)) return { state: "unchecked", detail: ".node-version 없음" };
  const wanted = readProjectText(file).trim().replace(/^v/, "");
  if (wanted !== runningVersion) return { state: "old", detail: `실행 중인 Node ${runningVersion}, .node-version은 ${wanted}` };
  return { state: "ok", detail: `Node ${runningVersion}, .node-version과 같음` };
}

// 운영체제 기능을 부르는 부분. 테스트는 이 객체를 바꿔 끼운다.
export function systemProbes(platform = process.platform) {
  const adb = findAdb(platform);
  const commandOptions = { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 };
  return {
    exeVersion(path) {
      if (platform !== "win32") return null;
      const output = execFileSync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", "(Get-Item -LiteralPath $env:BUILD_STATUS_PATH).VersionInfo.ProductVersion"],
        { env: { ...process.env, BUILD_STATUS_PATH: path }, encoding: "utf8" },
      );
      return output.trim() || null;
    },
    // adb devices는 adb 서버가 꺼져 있으면 켜고 그 안내를 stderr에 쓴다. 보고에 섞이지 않게 stderr는 버린다.
    androidDevices() {
      if (!adb) return null;
      return parseAdbDevices(execFileSync(adb, ["devices"], commandOptions));
    },
    androidVersion(serial, packageId) {
      const output = execFileSync(adb, ["-s", serial, "shell", "dumpsys", "package", packageId], commandOptions);
      return parseDumpsysVersion(output);
    },
    // Info.plist는 XML이나 바이너리 형식이라 plutil로 JSON으로 바꿔 읽는다.
    appInfo(appPath) {
      const output = execFileSync("plutil", ["-convert", "json", "-o", "-", join(appPath, "Contents", "Info.plist")], commandOptions);
      const plist = JSON.parse(output);
      return {
        bundleId: plist.CFBundleIdentifier ?? null,
        version: plist.CFBundleShortVersionString ?? null,
        executable: plist.CFBundleExecutable ?? null,
      };
    },
    spotlight(bundleId) {
      const output = execFileSync("mdfind", [`kMDItemCFBundleIdentifier == "${bundleId}"`], commandOptions);
      return output.split("\n").filter(Boolean);
    },
  };
}

// adb가 있는 Android SDK 폴더. 없으면 null.
export function androidSdkRoot(platform = process.platform) {
  const sdkRoots = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    platform === "win32" ? process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Android", "Sdk") : join(homedir(), "Library", "Android", "sdk"),
  ];
  return sdkRoots.find((sdkRoot) => sdkRoot && existsSync(join(sdkRoot, "platform-tools", adbName(platform)))) ?? null;
}

export function adbName(platform = process.platform) {
  return platform === "win32" ? "adb.exe" : "adb";
}

function findAdb(platform) {
  const sdkRoot = androidSdkRoot(platform);
  return sdkRoot && join(sdkRoot, "platform-tools", adbName(platform));
}

// adb에 보이는 기기와 상태. offline처럼 아직 연결 중인 기기도 들어 있다.
export function adbDeviceStates(adb) {
  const output = execFileSync(adb, ["devices"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 });
  return output.split(/\r?\n/).slice(1).map((line) => line.trim().split(/\s+/)).filter(([serial, state]) => serial && state);
}

// adb 서버가 이미 떠 있는지. 떠 있지 않았으면 부른 스크립트가 켠 것이므로 끝날 때 stopIdleAdbServer로 끈다.
export function adbServerRunning() {
  return new Promise((done) => {
    const port = Number(process.env.ANDROID_ADB_SERVER_PORT) || 5037; // adb도 이 환경 변수를 따른다.
    const socket = connect({ host: "127.0.0.1", port });
    const finish = (running) => {
      socket.destroy();
      done(running);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

// 연결된 기기가 없으면 adb 서버를 끈다. 기기가 있으면 다른 프로그램이 쓰고 있을 수 있으므로 두고 "in-use"를 돌려준다.
export function stopIdleAdbServer(adb) {
  try {
    if (adbDeviceStates(adb).length > 0) return "in-use";
    execFileSync(adb, ["kill-server"], { stdio: "ignore", timeout: 10000 });
    return "stopped";
  } catch {
    return "failed"; // 이미 꺼졌거나 adb가 응답하지 않는다. 점검이나 설치 결과를 바꾸지 않는다.
  }
}

// 설치 경로의 %환경 변수%(Windows)와 앞머리 ~(홈 폴더)를 푼다. 환경 변수가 비어 있으면 null.
export function expandPath(path) {
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  let missing = false;
  const expanded = path.replace(/%([A-Z_]+)%/g, (_, name) => {
    if (!process.env[name]) missing = true;
    return process.env[name] ?? "";
  });
  return missing ? null : resolve(expanded);
}

export function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

function osName(platform) {
  return { darwin: "macOS", win32: "Windows", linux: "Linux" }[platform] ?? platform;
}

export function formatTime(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const stateLabels = { ok: "최신", old: "오래됨", missing: "없음", unchecked: "미확인" };

function printReport(node, results, platform) {
  const lines = [`[${stateLabels[node.state]}] ${node.detail}`, ""];
  for (const product of results) {
    const version = product.version ? ` 소스 ${product.version}` : "";
    lines.push(`${product.name} (${product.dir})${version}`);
    if (product.note) lines.push(`  ${product.note}`);
    for (const check of product.checks) lines.push(`  [${stateLabels[check.state]}] ${check.label}: ${check.detail}`);
    lines.push("");
  }
  if (platform !== "win32" && platform !== "darwin") lines.push("이 운영체제의 설치본 대조는 아직 없습니다.");
  console.log(lines.join("\n").trimEnd());
}

async function main(args) {
  const usage = "사용법: node scripts/build-status.mjs [--json] [--docs [--staged]]";
  const unknown = args.filter((arg) => !["--json", "--docs", "--staged"].includes(arg));
  if (unknown.length > 0) {
    console.error(`알 수 없는 인자: ${unknown.join(" ")}\n${usage}`);
    return 2;
  }
  if (args.includes("--staged") && !args.includes("--docs")) {
    console.error(`--staged는 --docs와 함께 씁니다.\n${usage}`);
    return 2;
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  if (args.includes("--docs")) return mainDocs(root, args);
  const node = checkNodeVersion(root);
  const results = await checkProducts(root);
  if (args.includes("--json")) console.log(JSON.stringify({ node, products: results }, null, 2));
  else printReport(node, results, process.platform);
  const states = [node.state, ...results.flatMap((product) => product.checks.map((check) => check.state))];
  return states.some((state) => state === "old" || state === "missing") ? 1 : 0;
}

// 기기 조회가 adb 서버를 켜므로, 점검 전에 꺼져 있었으면 다시 끈다.
async function checkProducts(root) {
  const adb = findAdb(process.platform);
  const adbWasRunning = adb ? await adbServerRunning() : true;
  const probes = systemProbes();
  try {
    return products.map((product) => checkProduct(root, product, probes));
  } finally {
    if (!adbWasRunning) stopIdleAdbServer(adb);
  }
}

function mainDocs(root, args) {
  const staged = args.includes("--staged");
  const results = checkDocVersions(products, staged ? stagedReader(root) : workingTreeReader(root));
  const unregistered = unregisteredApps(products, staged ? stagedAppFolders(root) : workingAppFolders(root));
  const failed = results.filter((product) => product.checks.some((check) => check.state === "old" || check.state === "missing"));
  const line = (product, check) => `[${stateLabels[check.state]}] ${product.name} (${product.dir}) ${check.label}: ${check.detail}`;
  const unregisteredLines = unregistered.map((app) => `[미등록] apps/${app}: scripts/build-status.mjs의 products에 없음`);
  if (args.includes("--json")) console.log(JSON.stringify({ products: results, unregistered }, null, 2));
  // 커밋 전 검사는 통과하면 아무것도 출력하지 않는다.
  else if (!staged) console.log(results.flatMap((product) => product.checks.map((check) => line(product, check))).join("\n"));
  const where = staged ? "커밋할 내용에서 " : "";
  const problems = [];
  if (failed.length > 0) {
    problems.push(
      ...(staged ? failed.flatMap((product) => product.checks.map((check) => line(product, check))) : []),
      `${where}문서의 현재 버전이 소스와 맞지 않습니다. README 현재 상태 절 첫 문장의 현재 버전을 소스와 맞춥니다.`,
      "형식: docs/development.md의 \"문서의 현재 버전\"",
    );
  }
  if (unregistered.length > 0) {
    problems.push(
      ...unregisteredLines,
      `${where}점검 목록에 없는 앱이 있습니다. 등록하지 않은 앱은 빌드, 설치본, 문서 버전 점검에서 모두 빠집니다.`,
      "등록 방법: docs/development.md의 \"앱 추가\"",
    );
  }
  if (problems.length > 0 && !args.includes("--json")) console.error(problems.join("\n"));
  return failed.length > 0 || unregistered.length > 0 ? 1 : 0;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}

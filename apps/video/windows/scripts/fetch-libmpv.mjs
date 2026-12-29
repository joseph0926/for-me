// 재생 엔진(libmpv, LGPL 빌드)을 받아 src-tauri/vendor에 둔다. 파일 해시가 다르면 쓰지 않는다.
// 이미 받은 압축 파일이 있으면 그 경로를 인자로 준다: node scripts/fetch-libmpv.mjs <7z 경로>
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const release = "2026-12-28-ec8b33a694";
const archiveName = "mpv-dev-lgpl-x86_64-20261228-git-ec8b33a694.7z";
const archiveSha = "4cca8ed32be9eafc1228598416f5f3826aa14dabca00c9bf6d05da16b3d62423";
const dllSha = "6d98235c7dd161ec8224438334ec73228cf515bd6ff27f4455c8effd7c47990a";
const url = `https://github.com/zhongfly/mpv-winbuild/releases/download/${release}/${archiveName}`;

const vendor = resolve(import.meta.dirname, "../src-tauri/vendor");
const target = join(vendor, "libmpv-2.dll");
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

if (existsSync(target) && sha(target) === dllSha) {
  console.log("libmpv가 이미 있습니다");
  process.exit(0);
}

const work = mkdtempSync(join(tmpdir(), "video-libmpv-"));
try {
  const archive = join(work, archiveName);
  if (process.argv[2]) {
    copyFileSync(process.argv[2], archive);
  } else {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`내려받지 못했습니다: HTTP ${response.status}`);
    writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  }
  if (sha(archive) !== archiveSha) throw new Error("압축 파일의 해시가 다릅니다");
  // Windows에 들어 있는 tar는 7z도 푼다. Git Bash의 tar는 풀지 못해 경로를 고정한다.
  execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-xf", archive, "-C", work, "libmpv-2.dll"]);
  const dll = join(work, "libmpv-2.dll");
  if (sha(dll) !== dllSha) throw new Error("libmpv-2.dll의 해시가 다릅니다");
  mkdirSync(vendor, { recursive: true });
  copyFileSync(dll, target);
  console.log("libmpv를 받았습니다");
} finally {
  rmSync(work, { recursive: true, force: true });
}

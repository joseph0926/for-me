// 처음 한 번만 쓰는 바로가기와 개발 키 등록 화면. 전송 암호는 명령이나 파일에 넣지 않는다.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { availableKeys, exportKeys, groups, importKeys } from "./phone-keys.mjs";

function powershell(script, env = {}) {
  const encoded = Buffer.from("[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; " + script, "utf16le").toString("base64");
  return execFileSync("powershell.exe", ["-NoProfile", "-STA", "-EncodedCommand", encoded], {
    encoding: "utf8", env: { ...process.env, ...env }, windowsHide: true, stdio: "pipe", timeout: 300000,
  }).trim();
}

function chooseFile() {
  if (process.platform === "win32") {
    return powershell(`
      Add-Type -AssemblyName System.Windows.Forms
      $dialog = New-Object System.Windows.Forms.OpenFileDialog
      $dialog.Filter = '전송 파일|*.formekeys'
      if ($dialog.ShowDialog() -eq 'OK') { $dialog.FileName }
      $dialog.Dispose()
    `);
  }
  return execFileSync("/usr/bin/osascript", ["-e", 'try', "-e",
    'POSIX path of (choose file with prompt "전송 파일 선택")', "-e", 'on error number -128', "-e", 'return ""', "-e", "end try"],
  { encoding: "utf8", stdio: "pipe", timeout: 300000 }).trim();
}

function quote(text) {
  return "'" + text.replaceAll("'", "'\\''") + "'";
}

export function macCommand(node, script, mode) {
  return "#!/bin/zsh -l\n" + [node, script, mode].map(quote).join(" ") + "\n";
}

function shortcuts() {
  if (!["darwin", "win32"].includes(process.platform)) throw Error("Windows 또는 macOS에서 실행하세요.");
  for (const [mode, title] of [["update", "폰 앱 업데이트"], ["setup", "폰 앱 설정"]]) {
    const launcher = join(import.meta.dirname, "phone-launch.mjs");
    if (process.platform === "win32") {
      powershell(`
        $shell = New-Object -ComObject WScript.Shell
        $path = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) ($env:PHONE_TITLE + '.lnk')
        $link = $shell.CreateShortcut($path)
        $argsText = '"' + $env:PHONE_LAUNCHER + '" ' + $env:PHONE_MODE
        if (Test-Path -LiteralPath $path) {
          if ($link.TargetPath -ne $env:PHONE_NODE -or $link.Arguments -ne $argsText) { throw '이미 다른 바로가기가 있습니다.' }
        } else {
          $link.TargetPath = $env:PHONE_NODE
          $link.Arguments = $argsText
          $link.WorkingDirectory = Split-Path -Parent $env:PHONE_LAUNCHER
          $link.Save()
        }
        if ($shell.CreateShortcut($path).Arguments -ne $argsText) { throw '바로가기 확인 실패' }
      `, { PHONE_TITLE: title, PHONE_LAUNCHER: launcher, PHONE_MODE: mode, PHONE_NODE: process.execPath });
    } else {
      const file = join(homedir(), "Desktop", title + ".command");
      const content = macCommand(process.execPath, launcher, mode);
      if (!existsSync(file)) writeFileSync(file, content, { flag: "wx", mode: 0o700 });
      else if (readFileSync(file, "utf8") !== content) throw Error("같은 이름의 다른 바로가기가 있습니다.");
    }
    console.log("바탕화면 준비 완료  " + title);
  }
}

function show(keys) {
  for (const group of groups) console.log("  " + group.label + "   " + (keys.has(group.fingerprint) ? "키 확인됨" : "키 없음"));
}

async function password(label) {
  if (!process.stdin.isTTY) throw Error("직접 연 창에서 암호를 입력하세요.");
  process.stdout.write(label + " (화면에 표시되지 않음)  ");
  const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const rl = createInterface({ input: process.stdin, output: silent, terminal: true, historySize: 0 });
  try {
    return await rl.question("");
  } finally {
    rl.close();
    console.log();
  }
}

export async function setup() {
  const keys = availableKeys();
  show(keys);
  console.log("\n본인 소유이거나 키 보관이 허용된 머신에서만 가져오세요.");
  const menu = createInterface({ input: process.stdin, output: process.stdout });
  let action;
  try {
    action = await menu.question("1 가져오기   2 암호화해서 내보내기   그 외 종료  ");
  } finally {
    menu.close();
  }
  if (action === "1") {
    const file = chooseFile();
    if (!file) return;
    importKeys(file, await password("전송 암호"));
    show(availableKeys());
  } else if (action === "2") {
    if (!keys.size) throw Error("내보낼 키가 없습니다.");
    const secret = await password("새 전송 암호 14자 이상");
    if (secret !== await password("전송 암호 다시 입력")) throw Error("암호가 다릅니다.");
    const file = join(homedir(), "for-me-" + Date.now() + ".formekeys");
    exportKeys(keys, file, secret);
    console.log("암호화한 파일을 만들었습니다. 암호는 파일과 따로 보관하세요.\n" + file);
  }
}

if (import.meta.main) {
  try {
    const [mode, ...rest] = process.argv.slice(2);
    if (rest.length) throw Error("인자를 확인하세요.");
    if (mode === "--shortcuts") shortcuts();
    else if (mode === "--status") show(availableKeys());
    else if (!mode) await setup();
    else throw Error("지원하지 않는 설정입니다.");
  } catch (error) {
    console.error(error.code || error.cmd ? "설정 실패. 기존 바로가기, 키 파일과 실행 환경을 확인하세요." : error.message);
    process.exitCode = 1;
  }
}

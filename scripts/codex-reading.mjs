// Codex는 편집 직후 규칙을 받고, 검증을 마치면 위치와 이유만 고른다.
// 최종 코드는 종료 훅이 다시 확인해 읽는다. 임시 폴더에는 코드와 대화를 넣지 않는다.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmdirSync, unlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  appendJsonl, buildNote, checkedWhy, codeFile, files, forbiddenFile, kinds, maxLines, parseRange, readJsonl,
} from "./reading-notes.mjs";

const root = realpathSync(resolve(import.meta.dirname, ".."));
const script = join(root, "scripts/codex-reading.mjs");
const keyPattern = /^[a-f0-9]{32}$/;

function inside(path) {
  const name = relative(root, path);
  return !isAbsolute(name) && name !== ".." && !name.startsWith(".." + sep);
}

function source(path) {
  if (!inside(path) || forbiddenFile(path) || !codeFile.test(path)) return null;
  const file = relative(root, path);
  if (file.split(sep).some((part) => part.startsWith(".") || /^(node_modules|target|dist|build)$/.test(part))) return null;
  if (/(^|[/_.-])(secrets?|credentials?|private[_-]?key)([./_-]|$)/i.test(file)) return null;
  try {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.nlink !== 1 || realpathSync.native(path) !== path) return null;
    return { file, stamp: [stat.dev, stat.ino, stat.size, stat.ctimeMs].join(":") };
  } catch {
    return null;
  }
}

// 실패한 편집의 입력과 지운 파일은 남기지 않는다. 옮긴 파일은 새 이름으로 본다.
function patchSources(input) {
  if (input.tool_name !== "apply_patch") return [];
  const response = input.tool_response;
  const output = typeof response === "string" ? response : response?.output;
  if (response?.exit_code !== undefined && response.exit_code !== 0) return [];
  if (typeof output !== "string" || !/^Success\. Updated the following files:$/m.test(output)) return [];
  if (output.startsWith("Exit code:") && !/^Exit code: 0\r?\n/.test(output)) return [];
  return [...output.matchAll(/^[AM] (.+)$/gm)]
    .map(([, path]) => source(resolve(input.cwd, path)))
    .filter(Boolean);
}

// 이미 수정 중인 파일도 이번 명령이 다시 바꿀 수 있다. Git은 대상 목록만 제공한다.
function shellSources() {
  const paths = execFileSync("git", ["--no-optional-locks", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    cwd: root, encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"],
  });
  return paths.split("\0").filter((file) => codeFile.test(file))
    .map((file) => source(join(root, file))).filter(Boolean);
}

function shellEdits(input, key) {
  if (typeof input.tool_use_id !== "string" || !input.tool_use_id) return [];
  const before = input.hook_event_name === "PreToolUse";
  const name = "before-" + createHash("sha256").update(input.tool_use_id).digest("hex");
  // 한 요청 안에서도 명령이 겹치거나 나중에 끝날 수 있다. 명령문과 출력은 보관하지 않는다.
  if (before) {
    const entries = shellSources().map(({ file, stamp }) => [file, stamp]);
    writeFileSync(join(turnDir(key, true), name), JSON.stringify(entries), { flag: "wx", mode: 0o600 });
    return [];
  }
  const dir = turnDir(key);
  if (!dir) return [];
  const path = join(dir, name);
  if (!existsSync(path)) return [];
  try {
    const prior = new Map(JSON.parse(readFileSync(path, "utf8")));
    // 실패한 명령도 끝나기 전에 일부 파일을 썼을 수 있다.
    return shellSources().filter(({ file, stamp }) => prior.get(file) !== stamp);
  } finally {
    unlinkSync(path);
  }
}

function turnDir(key, create = false) {
  if (!keyPattern.test(key)) throw new Error("작업 번호를 확인하세요.");
  const dir = join(realpathSync(tmpdir()), "forme-reading-" + key);
  if (create) mkdirSync(dir, { mode: 0o700, recursive: true });
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return null;
  // Windows에는 소유자 번호가 없고 권한 비트는 읽기 전용 속성으로만 만든 값이다.
  // 그곳의 tmpdir()은 사용자별 %TEMP%이고 접근은 폴더 ACL이 막는다.
  const posixOpen = process.platform !== "win32" && (stat.uid !== process.getuid() || (stat.mode & 0o077));
  if (!stat.isDirectory() || posixOpen) throw new Error("임시 폴더를 확인하세요.");
  return dir;
}

function clear(dir) {
  for (const name of readdirSync(dir)) {
    if (["edits", "choice", "finishing"].includes(name) || /^before-[a-f0-9]{64}$/.test(name)) {
      unlinkSync(join(dir, name));
    }
  }
  rmdirSync(dir);
}

function instructions(key) {
  const command = 'node "' + script.replace(/["$\x60\\]/g, "\\$&") + '" ' + key;
  return [
    "이번 작업을 검증한 뒤 최종 답변 전에 다음 명령 중 하나만 실행하세요. 선택을 이미 마쳤다면 반복하지 마세요.",
    "이번에 직접 고친 코드 중 가장 불확실한 곳(unsure), 설계 선택(design), 버그의 원인(wrong) 중 한 곳을 고르세요.",
    "명령 실행 중 다른 작업이 바꾼 파일은 고르지 마세요. 직접 수정한 코드가 없으면 skip으로 사유만 남기세요.",
    "저장소 기준 파일 경로와 10~20줄, 구체적인 이유 한 줄을 씁니다. 비밀이나 개인 정보가 있는 파일은 제외하세요.",
    command + ' add "파일" 시작-끝 unsure "이유"',
    "단순 반복, 이름 변경 등 읽을 곳이 없으면 다음 명령으로 건너뜁니다.",
    command + ' skip "이유"',
    "명령이 실패해도 작업을 막지 말고 마치세요.",
  ].join("\n");
}

function rejectCredentials(text) {
  const patterns = [
    /-----BEGIN [\w ]*PRIVATE KEY-----/i,
    /\bBearer\s+[\w.-]{8,}/i,
    /\b(?:password|api[_-]?key|secret|access[_-]?token)\s*["']?\s*[:=]\s*["'`][^"'\s`]+/i,
    /\b(?:sk-|gh[pousr]_|github_pat_)[\w-]{16,}/i,
  ];
  if (patterns.some((pattern) => pattern.test(text))) throw new Error("민감한 값이 포함될 수 있습니다.");
}

function validate(dir, choice) {
  const why = checkedWhy(choice.why);
  rejectCredentials(why);
  if (choice.type === "skip") return { type: "skip", why };
  if (choice.type !== "note" || !Object.hasOwn(kinds, choice.kind)) throw new Error("종류를 확인하세요.");
  const { start, end } = parseRange(choice.lines);
  if (end - start + 1 > maxLines) throw new Error("20줄까지 고를 수 있습니다.");
  const current = source(resolve(root, choice.file));
  const last = readJsonl(join(dir, "edits")).findLast((edit) => edit.file === current?.file);
  if (!current || !last || last.stamp !== current.stamp || (choice.stamp && current.stamp !== choice.stamp)) {
    throw new Error("이 작업에서 고친 뒤 그대로 있는 코드 파일만 고를 수 있습니다.");
  }
  return { type: "note", ...current, lines: choice.lines, kind: choice.kind, why };
}

function choose([key, action, ...args]) {
  const dir = turnDir(key);
  if (!dir) throw new Error("종료된 작업입니다.");
  let choice;
  if (action === "skip" && args.length === 1) choice = { type: "skip", why: args[0] };
  else if (action === "add" && args.length === 4) {
    const [file, lines, kind, why] = args;
    choice = { type: "note", file, lines, kind, why };
  } else throw new Error("add 또는 skip의 인자를 확인하세요.");
  const record = validate(dir, choice);
  writeFileSync(join(dir, "choice"), JSON.stringify(record), { flag: "wx", mode: 0o600 });
  console.log("선택했습니다. 작업이 끝나면 읽을거리 기록에 반영합니다.");
}

function save(dir, identity, at) {
  const choice = validate(dir, JSON.parse(readFileSync(join(dir, "choice"), "utf8")));
  let record;
  if (choice.type === "skip") {
    record = { ...choice, id: randomUUID(), at };
  } else {
    record = buildNote({ ...choice, cwd: root, sessionId: identity.sessionId });
    if (source(resolve(root, choice.file))?.stamp !== choice.stamp) throw new Error("파일이 바뀌었습니다.");
  }
  if (record.type === "note") rejectCredentials([...record.code, ...record.outside.map((line) => line.text)].join("\n"));
  appendJsonl(files.notes(), { ...record, ...identity });
}

function stop(input, dir, key) {
  // 동시에 온 종료 요청 중 하나만 처리한다. 중단과 종료 뒤에는 작업별 폴더가 없다.
  const lock = join(dir, "finishing");
  writeFileSync(lock, "", { flag: "wx" });
  let retry = false;
  try {
    const identity = { agent: "codex", sessionId: input.session_id, turnId: input.turn_id };
    // 다른 종료 훅이 작업을 연장해 새 편집이 생겨도 같은 요청에 두 번 남기지 않는다.
    const previousEvents = readJsonl(files.hook()).filter((event) =>
      event?.agent === "codex" && event.sessionId === identity.sessionId && event.turnId === identity.turnId);
    if (previousEvents.some((event) => event.outcome !== "blocked")) return {};
    const previous = previousEvents.length ? Date.parse(previousEvents[0].at) : null;
    const at = new Date().toISOString();
    const log = (outcome) => appendJsonl(files.hook(), {
      ...identity, at, outcome, extraTurnMs: previous === null ? undefined : Date.now() - previous,
    });
    if (existsSync(join(dir, "choice"))) {
      try {
        save(dir, identity, at);
      } catch (error) {
        log("failed");
        throw error;
      }
      log(previous === null ? "recorded" : "recorded-after-block");
    } else if (previous !== null || input.stop_hook_active) {
      log(previous === null ? "missing" : "missing-after-block");
    } else {
      log("blocked");
      retry = true;
      return { decision: "block", reason: "읽을거리 선택이 빠졌습니다. 코드 변경 없이 한 번만 처리하세요.\n" + instructions(key) };
    }
    return {};
  } finally {
    if (retry) unlinkSync(lock);
    else clear(dir);
  }
}

function hook(input) {
  if (![input.session_id, input.turn_id, input.cwd].every((value) => typeof value === "string" && value)) return {};
  if (!isAbsolute(input.cwd) || !inside(realpathSync(input.cwd))) return {};
  const key = createHash("sha256").update(JSON.stringify([root, input.session_id, input.turn_id])).digest("hex").slice(0, 32);
  if (input.hook_event_name === "PostToolUse" || input.hook_event_name === "PreToolUse") {
    if (input.hook_event_name === "PreToolUse" && input.tool_name !== "Bash") return {};
    const edits = input.tool_name === "Bash" ? shellEdits(input, key) : patchSources(input);
    if (!edits.length) return {};
    const path = join(turnDir(key, true), "edits");
    const first = !existsSync(path);
    for (const entry of edits) appendJsonl(path, entry);
    if (first) return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: instructions(key) } };
  } else if (input.hook_event_name === "Stop" || input.hook_event_name === "Interrupt") {
    const dir = turnDir(key);
    if (!dir) return {};
    if (input.hook_event_name === "Interrupt" || !existsSync(join(dir, "edits"))) clear(dir);
    else return stop(input, dir, key);
  }
  return {};
}

if (import.meta.main) {
  if (process.argv[2] === "hook") {
    try {
      console.log(JSON.stringify(hook(JSON.parse(readFileSync(0, "utf8")))));
    } catch {
      console.log(JSON.stringify({ systemMessage: "읽을거리 기록을 마치지 못했습니다. 작업은 계속합니다." }));
    }
  } else {
    try {
      choose(process.argv.slice(2));
    } catch {
      console.error("읽을거리를 선택하지 못했습니다. 작업 번호, 편집한 파일, 줄 범위와 중복 선택 여부를 확인하세요.");
      process.exitCode = 2;
    }
  }
}

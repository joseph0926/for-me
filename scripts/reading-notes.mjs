#!/usr/bin/env node
// 에이전트가 작업 끝에 "사람이 읽어 볼 코드 한 곳"을 남기는 기록 명령과, 빠뜨린 턴을 한 번 되돌려 보내는
// Claude Code 작업 종료 훅(Stop)이다. 무엇을 왜 만드는지는 docs/agent-workspace.md가 소유한다.
// 읽을거리에는 코드 조각이 들어가므로 저장소가 아니라 이 머신의 홈 폴더(~/.agent-workspace)에만 쓴다.
// 여기의 stop-hook은 등록한 세션에서만 동작한다. Codex용 처리는 codex-reading.mjs에 있다.
// 훅이 실패하거나 판단할 수 없으면 아무것도 출력하지 않아 턴을 막지 않는다.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const maxLines = 20;
const maxWhyLength = 200;

export const kinds = {
  unsure: "가장 자신 없는 곳",
  design: "설계가 갈린 곳",
  wrong: "결과가 틀렸다고 한 곳",
};

// 훅이 "코드를 고친 턴"으로 보는 확장자. 문서와 설정 파일(md, json, toml, yaml, xml)은 읽을거리 대상이 아니다.
export const codeFile = /\.(c|cc|cjs|cpp|cs|css|go|h|html|java|js|jsx|kt|kts|mjs|py|rb|rs|scss|sh|sql|swift|ts|tsx|vue)$/i;
const editTools = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);

function dataDir() {
  return process.env.AGENT_WORKSPACE_DIR || join(homedir(), ".agent-workspace");
}

export const files = {
  notes: () => join(dataDir(), "notes.jsonl"),
  sessions: () => join(dataDir(), "sessions.jsonl"),
  hook: () => join(dataDir(), "hook.jsonl"),
  reads: () => join(dataDir(), "reads.jsonl"),
};

// 한 줄이 깨져도 나머지 기록은 읽는다.
export function readJsonl(path) {
  if (!existsSync(path)) return [];
  const records = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      records.push(JSON.parse(line));
    } catch {
      continue;
    }
  }
  return records;
}

export function appendJsonl(path, record) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  appendFileSync(path, JSON.stringify(record) + "\n", { mode: 0o600 });
}

class UsageError extends Error {}

export function parseRange(text) {
  const match = /^(\d+)(?:-(\d+))?$/.exec(text ?? "");
  if (!match) throw new UsageError(`--lines는 "12-28" 또는 "12" 형식입니다: ${text}`);
  const start = Number(match[1]);
  const end = Number(match[2] ?? match[1]);
  if (start < 1 || end < start) throw new UsageError(`줄 범위가 맞지 않습니다: ${text}`);
  return { start, end };
}

// `git diff -U0`의 묶음 머리줄(@@ -a,b +c,d @@)에서 바뀐 뒤 파일의 줄 번호를 모은다. d가 0이면 삭제만 한 묶음이다.
export function changedLineNumbers(diff) {
  const changed = new Set();
  for (const line of diff.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!hunk) continue;
    const first = Number(hunk[1]);
    const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
    for (let n = first; n < first + count; n += 1) changed.add(n);
  }
  return changed;
}

function git(args, cwd) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
}

// 마지막 커밋과 비교해 범위 안에서 바뀐 줄. Git 저장소가 아니거나 비교할 수 없으면 null(모름)이다.
// 이미 커밋한 뒤에 기록하면 비교할 변경이 없어 빈 배열이 된다.
function changedInRange(file, start, end) {
  const root = git(["rev-parse", "--show-toplevel"], dirname(file))?.trim();
  if (!root) return { root: null, changedLines: null };
  const range = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const tracked = git(["ls-files", "--error-unmatch", "--", file], root) !== null;
  if (!tracked) return { root, changedLines: range };
  const diff = git(["diff", "-U0", "HEAD", "--", file], root);
  if (diff === null) return { root, changedLines: null };
  const changed = changedLineNumbers(diff);
  return { root, changedLines: range.filter((n) => changed.has(n)) };
}

// 조각 안에서 쓰였지만 조각 밖에서 선언된 이름의 선언 줄을 찾는다. 조각만 보면 값이 어디서 왔는지 알 수 없어서 붙인다.
// 문법을 해석하지 않는 어림이다. 같은 파일에서 이름이 같은 선언 중 조각 바로 위의 것을 고르므로 다른 함수의
// 같은 이름을 가리킬 수 있고, 여러 줄에 걸친 선언은 놓치며, 다른 파일에서 온 이름은 가져오는 줄까지만 찾는다.
export const maxOutsideLines = 5;
const declarationWords = "const|let|var|val|function|func|fun|fn|def|class|struct|enum|interface|type";
const keywords = new Set(
  ("as async await break case catch class const continue def default do else enum export extends false finally fn for from " +
    "func function if import in interface let match new null of return static struct switch this throw true try type " +
    "typeof undefined use val var void while yield").split(" "),
);

function withoutStringsAndComments(line) {
  if (/^\s*(\/\/|\/\*|\*|#[\s!])/.test(line)) return "";
  return line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""').replace(/\/\/.*$/, "");
}

// `a.b`의 b와 `{ key: 값 }`의 key, 그리고 `\n`처럼 역빗금 뒤에 오는 글자는 그 이름의 변수를 쓰는 것이 아니므로 뺀다.
// `{ key }`와 `...rest`는 변수를 쓴다.
function usedNames(lines) {
  const names = new Set();
  for (const raw of lines) {
    const line = withoutStringsAndComments(raw);
    for (const match of line.matchAll(/(?<![\w$\\])[A-Za-z_$][\w$]*/g)) {
      const before = line.slice(0, match.index).trimEnd();
      const after = line.slice(match.index + match[0].length).trimStart();
      const isProperty = /(?:^|[^.])\.$/.test(before);
      const isKey = /^:(?!:)/.test(after) && (before === "" || /[{,(]$/.test(before));
      if (!isProperty && !isKey && !keywords.has(match[0])) names.add(match[0]);
    }
  }
  return names;
}

function declarationPatterns(name) {
  const word = `(?<![\\w$.])${name.replaceAll("$", "\\$")}(?![\\w$])`;
  return [
    new RegExp(`\\b(?:${declarationWords})\\s+(?:mut\\s+)?${word}`),
    // 구조 분해: const { a, b } = ..., const [a, b] = ...
    new RegExp(`\\b(?:const|let|var)\\s*[\\[{][^=]*${word}[^=]*[\\]}]\\s*=`),
    // 함수와 화살표 함수의 매개변수
    new RegExp(`\\b(?:function|func|fun|fn|def)\\b[^(]*\\([^)]*${word}`),
    new RegExp(`\\((?:[^()]*,\\s*)?${word}[^()]*\\)\\s*(?::[^=]+)?=>|${word}\\s*=>`),
    // 가져오는 줄. 뒤에 공백을 요구해 use(값)이나 import(경로) 같은 호출을 선언으로 읽지 않는다.
    new RegExp(`^\\s*(?:import|use)\\s+.*${word}|^\\s*from\\s+\\S+\\s+import\\s+.*${word}`),
    new RegExp(`\\b(?:for|catch)\\s*\\(?\\s*${word}`),
    // 선언 낱말 없이 값을 넣는 언어(Python의 a = 1, Go의 a := 1)
    new RegExp(`^\\s*${word}\\s*:?=(?!=)`),
  ];
}

export function outsideNames(lines, start, end, limit = maxOutsideLines) {
  const code = lines.map(withoutStringsAndComments);
  const byLine = new Map();
  for (const name of usedNames(lines.slice(start - 1, end))) {
    const patterns = declarationPatterns(name);
    const declared = [];
    code.forEach((line, index) => {
      if (line.includes(name) && patterns.some((pattern) => pattern.test(line))) declared.push(index + 1);
    });
    // 조각 안에 선언이 있으면 조각만으로 읽힌다.
    if (declared.length === 0 || declared.some((line) => line >= start && line <= end)) continue;
    const line = declared.filter((n) => n < start).at(-1) ?? declared[0];
    byLine.set(line, [...(byLine.get(line) ?? []), name]);
  }
  // 조각 위의 선언을 가까운 순으로 먼저 고르고, 남는 자리에 조각 아래의 선언을 가까운 순으로 넣는다.
  const distance = (line) => (line < start ? start - line : lines.length + line - end);
  return [...byLine.keys()]
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, limit)
    .sort((a, b) => a - b)
    .map((line) => ({ line, names: byLine.get(line), text: lines[line - 1].trim().slice(0, 160) }));
}

export function checkedWhy(why) {
  const text = (why ?? "").trim();
  if (!text) throw new UsageError("--why에 이유 한 줄이 필요합니다.");
  if (/[\r\n]/.test(text)) throw new UsageError("--why는 한 줄이어야 합니다.");
  if (text.length > maxWhyLength) throw new UsageError(`--why는 ${maxWhyLength}자 이하입니다(지금 ${text.length}자).`);
  return text;
}

// 읽을거리 한 건. 파일이 나중에 바뀌어도 읽을 수 있게 기록 시점의 코드를 함께 담는다.
export function buildNote({ file, lines, kind, why, cwd, sessionId, now = new Date() }) {
  if (!Object.hasOwn(kinds, kind ?? "")) {
    throw new UsageError(`--kind는 ${Object.keys(kinds).join(", ")} 중 하나입니다: ${kind}`);
  }
  if (!file) throw new UsageError("--file이 필요합니다.");
  const { start, end } = parseRange(lines);
  if (end - start + 1 > maxLines) {
    throw new UsageError(`한 곳은 ${maxLines}줄 이하입니다(지금 ${end - start + 1}줄). 가장 중요한 부분만 고르세요.`);
  }
  const given = resolve(cwd, file);
  if (forbiddenFile(given)) throw new UsageError("기록할 수 없는 파일입니다.");
  if (!existsSync(given) || !statSync(given).isFile()) throw new UsageError(`파일이 없습니다: ${given}`);
  // Git이 알려 주는 저장소 경로는 링크를 푼 경로라서, 같은 기준으로 맞춰야 저장소 안 상대 경로가 나온다.
  const path = realpathSync(given);
  if (forbiddenFile(path)) throw new UsageError("기록할 수 없는 파일입니다.");
  const text = readFileSync(path, "utf8").split(/\r?\n/);
  if (end > text.length) throw new UsageError(`${file}은 ${text.length}줄입니다. 범위를 확인하세요: ${lines}`);
  const { root, changedLines } = changedInRange(path, start, end);
  return {
    type: "note",
    id: randomUUID(),
    at: now.toISOString(),
    sessionId: sessionId ?? null,
    repo: root,
    file: root ? relative(root, path) : path,
    startLine: start,
    endLine: end,
    kind,
    why: checkedWhy(why),
    code: text.slice(start - 1, end),
    changedLines,
    outside: outsideNames(text, start, end),
  };
}

export function forbiddenFile(path) {
  return /(^|[/\\])\.env(?:[./\\]|$)/i.test(path);
}

function isHumanPrompt(entry) {
  // 대화가 길어져 요약으로 바뀐 자리(isCompactSummary)는 새 요청이 아니므로 턴을 끊지 않는다.
  if (entry.type !== "user" || entry.isMeta || entry.isSidechain || entry.isCompactSummary) return false;
  const content = entry.message?.content;
  if (Array.isArray(content) && content.some((part) => part.type === "tool_result")) return false;
  if (entry.origin) return entry.origin.kind === "human";
  // origin이 없는 옛 기록은 시스템이 끼워 넣은 꼬리표 메시지를 글머리로 가른다.
  const text = typeof content === "string" ? content : (content ?? []).map((part) => part.text ?? "").join("");
  return !text.trimStart().startsWith("<");
}

// 세션 기록에서 사용자의 마지막 메시지 뒤, 곧 이번 턴에 편집 도구로 고친 코드 파일.
// 하위 에이전트나 셸 명령으로 바꾼 파일은 이 기록에 편집 호출로 남지 않아 세지 못한다.
export function currentTurn(entries) {
  let startedAt = null;
  let edited = new Set();
  for (const entry of entries) {
    if (isHumanPrompt(entry)) {
      startedAt = entry.timestamp ?? null;
      edited = new Set();
    } else if (entry.type === "assistant" && !entry.isSidechain && Array.isArray(entry.message?.content)) {
      for (const part of entry.message.content) {
        const path = part.input?.file_path ?? part.input?.notebook_path;
        if (part.type === "tool_use" && editTools.has(part.name) && typeof path === "string" && codeFile.test(path)) {
          edited.add(path);
        }
      }
    }
  }
  return { startedAt, editedFiles: [...edited] };
}

// 훅의 판정. turnEvents는 이 세션의 같은 턴에 대해 훅이 앞서 남긴 판정들이다.
// 백그라운드 작업 알림처럼 사용자 메시지 없이 에이전트가 다시 돌면 한 턴에 훅이 여러 번 불리므로,
// 마지막 판정만 보지 않고 턴 전체에서 이미 되돌린 적이 있는지를 본다. 같은 턴을 두 번 되돌리지 않는다.
// - no-code-edit: 코드 파일을 고치지 않은 턴
// - recorded: 되돌리기 전에 에이전트가 스스로 남김(규칙만으로 충분했던 턴)
// - blocked: 남기지 않아 한 번 되돌림
// - recorded-after-block / missing-after-block: 되돌린 뒤의 결과
export function judgeStop({ turn, sessionId, records, turnEvents, stopHookActive }) {
  if (turn.startedAt === null || turn.editedFiles.length === 0) return "no-code-edit";
  const turnStart = Date.parse(turn.startedAt);
  const recorded = records.some((record) => record.sessionId === sessionId && Date.parse(record.at) >= turnStart);
  const blockedThisTurn = turnEvents.some((event) => event.outcome === "blocked");
  if (recorded) return blockedThisTurn ? "recorded-after-block" : "recorded";
  return blockedThisTurn || stopHookActive ? "missing-after-block" : "blocked";
}

const self = fileURLToPath(import.meta.url);

export function ruleText() {
  return [
    "읽을거리 규칙: 코드 파일을 고친 턴을 마칠 때, 사람이 1분 안에 읽어 볼 한 곳을 남긴다.",
    `- 고르는 기준: 이번 변경에서 틀렸을 가능성이 가장 큰 곳(검증하지 못한 분기, 추측으로 쓴 부분)을 --kind unsure로 남긴다.`,
    "  구조를 선택한 작업이면 다른 방법 대신 이쪽을 고른 곳을 --kind design으로, 사용자가 결과가 틀렸다고 한 턴이면 관련된 곳을 --kind wrong으로 남긴다.",
    `- 한 곳은 ${maxLines}줄 이하(10~20줄 권장)이고 이유는 한 줄이다. 이유에는 무엇이 불확실한지 또는 왜 이쪽을 골랐는지를 쓴다.`,
    "- 이름만 바꾸거나 같은 수정을 되풀이한 턴처럼 읽을 곳이 없으면 skip으로 이유를 남긴다. 억지로 고르지 않는다.",
    "- 남긴 사실을 최종 답에서 길게 설명하지 않는다.",
    `명령: node ${self} add --file <경로> --lines <시작-끝> --kind <unsure|design|wrong> --why "<이유 한 줄>"`,
    `      node ${self} skip --why "<읽을 곳이 없는 이유>"`,
  ].join("\n");
}

function blockMessage(turn) {
  return [
    `이번 턴에 코드 파일 ${turn.editedFiles.length}개를 고쳤지만 읽을거리를 남기지 않았습니다. 아래 규칙대로 하나를 실행한 뒤 마치세요.`,
    ruleText(),
  ].join("\n");
}

function findTranscript(input) {
  if (typeof input.transcript_path === "string" && existsSync(input.transcript_path)) return input.transcript_path;
  const projects = join(homedir(), ".claude", "projects");
  if (!existsSync(projects)) return null;
  for (const project of readdirSync(projects)) {
    const path = join(projects, project, `${input.session_id}.jsonl`);
    if (existsSync(path)) return path;
  }
  return null;
}

function isEnrolled(sessionId) {
  return readJsonl(files.sessions()).some((session) => session.sessionId === sessionId);
}

function stopHook() {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const sessionId = input.session_id;
  if (typeof sessionId !== "string" || !isEnrolled(sessionId)) return 0;
  const transcript = findTranscript(input);
  if (!transcript) return 0;
  const turn = currentTurn(readJsonl(transcript));
  const now = new Date();
  const turnEvents = readJsonl(files.hook()).filter(
    (event) => event.sessionId === sessionId && event.turnStartedAt === turn.startedAt,
  );
  const outcome = judgeStop({
    turn,
    sessionId,
    records: readJsonl(files.notes()),
    turnEvents,
    stopHookActive: input.stop_hook_active === true,
  });
  const lastEvent = turnEvents.at(-1);
  const afterBlock = lastEvent?.outcome === "blocked";
  appendJsonl(files.hook(), {
    at: now.toISOString(),
    sessionId,
    outcome,
    turnStartedAt: turn.startedAt,
    editedFiles: turn.editedFiles.length,
    // 되돌린 뒤 다시 멈출 때까지 걸린 시간. 훅이 만든 추가 턴의 비용을 재는 값이다.
    extraTurnMs: afterBlock ? now.getTime() - Date.parse(lastEvent.at) : undefined,
    inputKeys: Object.keys(input).sort(),
  });
  if (outcome !== "blocked") return 0;
  // Claude Code는 Stop 훅의 이 출력을 받으면 멈추지 않고 reason을 에이전트에게 전해 한 번 더 돌린다.
  console.log(JSON.stringify({ decision: "block", reason: blockMessage(turn) }));
  return 0;
}

function options(args) {
  const parsed = {};
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i];
    if (!name.startsWith("--") || args[i + 1] === undefined) throw new UsageError(`알 수 없는 인자: ${name}`);
    parsed[name.slice(2)] = args[i + 1];
  }
  return parsed;
}

function only(parsed, allowed) {
  const unknown = Object.keys(parsed).find((name) => !allowed.includes(name));
  if (unknown) throw new UsageError(`알 수 없는 인자: --${unknown}`);
  return parsed;
}

function currentSessionId(parsed) {
  return parsed.session ?? process.env.CLAUDE_CODE_SESSION_ID ?? null;
}

function enroll(parsed) {
  const sessionId = currentSessionId(parsed);
  if (!sessionId) throw new UsageError("세션 ID를 알 수 없습니다. --session <ID>로 지정하세요.");
  if (!isEnrolled(sessionId)) {
    appendJsonl(files.sessions(), { sessionId, at: new Date().toISOString(), cwd: process.cwd() });
  }
  console.log(`이 세션(${sessionId})을 읽을거리 대상으로 등록했습니다.\n${ruleText()}`);
}

function formatNote(note) {
  const head = `${note.at.slice(0, 16).replace("T", " ")}  [${kinds[note.kind] ?? note.kind}]  ${note.file}:${note.startLine}-${note.endLine}`;
  const changed = new Set(note.changedLines ?? []);
  const code = note.code.map((line, i) => {
    const number = note.startLine + i;
    return `${changed.has(number) ? "+" : " "} ${String(number).padStart(4)}  ${line}`;
  });
  // 선언 줄 붙이기 전에 남긴 읽을거리에는 outside가 없다.
  const outside = (note.outside ?? []).map((item) => `  ${String(item.line).padStart(4)}  ${item.text}`);
  const origin = outside.length > 0 ? ["  조각 밖에서 온 이름:", ...outside, "  조각:"] : [];
  return [head, `  이유: ${note.why}`, ...origin, ...code].join("\n");
}

function list(parsed) {
  const limit = Number(parsed.limit ?? 10);
  if (!Number.isInteger(limit) || limit < 1) throw new UsageError(`--limit은 1 이상의 정수입니다: ${parsed.limit}`);
  const records = readJsonl(files.notes()).slice(-limit);
  if (records.length === 0) return console.log("남긴 읽을거리가 없습니다.");
  for (const record of records) {
    console.log(record.type === "note" ? formatNote(record) : `${record.at.slice(0, 16).replace("T", " ")}  [건너뜀]  ${record.why}`);
    console.log("");
  }
}

function turnKey(event) {
  return JSON.stringify([event.agent, event.sessionId, event.turnId ?? event.turnStartedAt]);
}

// 한 턴에 훅이 여러 번 불릴 수 있어 판정 건수가 아니라 턴 단위로 센다.
export function summarizeTurns(events) {
  const turns = new Map();
  for (const event of events) {
    const key = turnKey(event);
    turns.set(key, [...(turns.get(key) ?? []), event.outcome]);
  }
  const summary = { noCodeEdit: 0, self: 0, blocked: 0, recordedAfterBlock: 0, missingAfterBlock: 0 };
  for (const outcomes of turns.values()) {
    if (outcomes.includes("blocked")) {
      summary.blocked += 1;
      if (outcomes.includes("recorded-after-block")) summary.recordedAfterBlock += 1;
      else if (outcomes.includes("missing-after-block")) summary.missingAfterBlock += 1;
    } else if (outcomes.includes("recorded")) {
      summary.self += 1;
    } else if (outcomes.includes("no-code-edit")) {
      summary.noCodeEdit += 1;
    }
  }
  return summary;
}

// 같은 보기를 주기적으로 덧붙이므로 마지막 값만 쓴다. 여러 번 본 읽을거리도 한 건이다.
export function exposure(notes, reads) {
  const ids = new Set(notes.filter((note) => note.type === "note").map((note) => note.id));
  const views = new Map();
  for (const view of reads) {
    if (typeof view?.viewId === "string" && ids.has(view.noteId) && Number.isFinite(view.visibleMs)) {
      views.set(view.viewId, view);
    }
  }
  const seen = new Set();
  for (const view of views.values()) if (view.visibleMs > 10_000) seen.add(view.noteId);
  return { count: seen.size, total: ids.size };
}

function stats(codexOnly) {
  const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const selected = (row) => row && (!codexOnly || (row.agent === "codex" && Date.parse(row.at) >= since));
  const events = readJsonl(files.hook()).filter(selected);
  if (codexOnly) console.log("최근 7일에 기록한 Codex 작업");
  const turns = summarizeTurns(events);
  const extra = events.map((event) => event.extraTurnMs).filter((ms) => typeof ms === "number").sort((a, b) => a - b);
  const edited = new Set(events.filter((e) => e.outcome !== "no-code-edit").map(turnKey));
  console.log(`코드를 고친 턴 ${edited.size}개` + (codexOnly ? "" : ` (코드를 고치지 않아 지나간 턴 ${turns.noCodeEdit}개)`));
  if (codexOnly) {
    const failed = events.filter((e) => e.outcome === "failed").length;
    const missing = events.filter((e) => e.outcome === "missing").length;
    console.log(`  기록 실패 ${failed} / 다른 자동화가 이미 작업을 연장해 건너뜀 ${missing}`);
  }
  console.log(`  스스로 남김 ${turns.self} / 훅이 되돌림 ${turns.blocked}`);
  console.log(`  되돌린 뒤 남김 ${turns.recordedAfterBlock} / 되돌려도 안 남김 ${turns.missingAfterBlock}`);
  if (extra.length > 0) console.log(`  추가 턴에 걸린 시간 중앙값 ${Math.round(extra[Math.floor(extra.length / 2)] / 1000)}초 (${extra.length}건)`);
  const records = readJsonl(files.notes()).filter(selected);
  console.log(`읽을거리 ${records.filter((r) => r.type === "note").length}건, 건너뜀 ${records.filter((r) => r.type === "skip").length}건`);
  if (codexOnly) {
    const { count, total } = exposure(records, readJsonl(files.reads()));
    const ratio = total ? `${(100 * count / total).toFixed(1)}%` : "집계 대상 없음";
    console.log(`한 번에 10초 넘게 화면에 보인 읽을거리 ${count}/${total}건 (${ratio})`);
  }
}

function main([command, ...args]) {
  if (command === "stop-hook") return stopHook();
  const parsed = options(args);
  if (command === "add") {
    only(parsed, ["file", "lines", "kind", "why", "session"]);
    const note = buildNote({ ...parsed, cwd: process.cwd(), sessionId: currentSessionId(parsed) });
    appendJsonl(files.notes(), note);
    console.log(`읽을거리를 남겼습니다: ${note.file}:${note.startLine}-${note.endLine} (${kinds[note.kind]})`);
  } else if (command === "skip") {
    only(parsed, ["why", "session"]);
    appendJsonl(files.notes(), {
      type: "skip", id: randomUUID(), at: new Date().toISOString(), sessionId: currentSessionId(parsed), why: checkedWhy(parsed.why),
    });
    console.log("이번 턴은 읽을거리 없이 지나갑니다.");
  } else if (command === "enroll") {
    enroll(only(parsed, ["session"]));
  } else if (command === "list") {
    list(only(parsed, ["limit"]));
  } else if (command === "stats") {
    only(parsed, ["agent"]);
    if (parsed.agent && parsed.agent !== "codex") throw new UsageError("--agent에는 codex만 쓸 수 있습니다.");
    stats(parsed.agent === "codex");
  } else {
    throw new UsageError("사용법: reading-notes.mjs <add|skip|enroll|list|stats|stop-hook> [--이름 값 ...]");
  }
  return 0;
}

if (import.meta.main) {
  const command = process.argv[2];
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    if (command === "stop-hook") {
      // 훅 자체의 고장으로 사용자의 턴을 막지 않는다.
      process.exitCode = 0;
    } else {
      console.error(error instanceof UsageError ? error.message : error);
      process.exitCode = error instanceof UsageError ? 2 : 1;
    }
  }
}

#!/usr/bin/env node
// 저장소 문서의 할 일과 이 머신 기록 도구의 열린 요청을 대조한다.
// 기본은 읽기만 한다. 할 일의 상태는 Git으로 나뉘는 문서가 소유하고, 기록 도구(apps/journal/data, Git 제외)는 머신마다
// 따로라서 한 머신에서 끝낸 일이 다른 머신 기록에는 열린 채 남는다. --close-behind만 그 요청을 기록 도구 CLI로 닫는다.
// 규칙은 docs/development.md의 "할 일"이 소유한다.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const skippedDirs = new Set(["node_modules", "dist", "target", "build", ".gradle", ".kotlin", ".git", "data", "legacy"]);

// 기록 도구의 할 일 요청 제목은 "할 일: <제목>"이고, 문서에는 "<제목>"만 쓴다.
const journalTodoPrefix = "할 일: ";

// 다른 저장소로 옮긴 앱의 할 일 문서. 기록 도구에서는 그 앱의 폴더를 비워 둔다. 경로는 이 저장소 기준이다.
// 오늘의레퍼런스는 2026-12-03 비공개 저장소로 옮겼고 그 할 일은 그 저장소의 docs/scope.md가 소유한다.
export const movedAppDocs = [{ appId: "today-ref", file: "../today-ref/docs/scope.md" }];

// "- [ ] **제목.** 설명" 또는 "- [ ] 제목. 설명"에서 제목을 뽑는다.
export function parseTodoLine(line) {
  const match = line.match(/^\s*- \[( |x)\] (.*)$/);
  if (!match) return null;
  const done = match[1] === "x";
  const text = match[2];
  const bold = text.match(/^\*\*(.+?)\*\*/);
  const raw = bold ? bold[1] : text.split(/(?<=[.?!])\s/)[0];
  return { done, title: raw.trim().replace(/[.。]$/, "") };
}

function readTodos(path, file, extra = {}) {
  const todos = [];
  readFileSync(path, "utf8").split(/\r?\n/).forEach((line, index) => {
    const todo = parseTodoLine(line);
    if (todo) todos.push({ ...todo, ...extra, file, line: index + 1 });
  });
  return todos;
}

export function collectDocTodos(root) {
  const todos = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!skippedDirs.has(entry.name) && !entry.name.startsWith(".")) visit(join(dir, entry.name));
      } else if (entry.isFile() && !entry.name.startsWith(".env") && entry.name.endsWith(".md")) {
        const path = join(dir, entry.name);
        todos.push(...readTodos(path, relative(root, path).replaceAll("\\", "/")));
      }
    }
  };
  visit(root);
  return todos;
}

// 옮긴 앱의 할 일. 그 저장소가 없는 머신에서는 건너뛰고, apps에 읽은 앱만 남겨 대조 대상을 알린다.
// 경로 중간에 링크가 있으면 다른 곳의 문서일 수 있어 읽지 않는다.
export function collectMovedTodos(root, docs = movedAppDocs) {
  const base = realpathSync(root);
  const todos = [];
  const apps = new Set();
  for (const doc of docs) {
    const path = resolve(base, doc.file);
    if (!existsSync(path) || realpathSync(path) !== path || !lstatSync(path).isFile()) continue;
    todos.push(...readTodos(path, doc.file, { appId: doc.appId }));
    apps.add(doc.appId);
  }
  return { todos, apps };
}

export function requestTitle(record) {
  return record.title.startsWith(journalTodoPrefix) ? record.title.slice(journalTodoPrefix.length) : record.title;
}

// 문서에 있어야 하는 기록: 시작하지 않은 요청(open)과 아직 끝나지 않은 "결정 대기:" 요청.
export function journalTodos(journal) {
  return journal.records
    .filter((r) => !r.deleted && r.kind === "request")
    .filter((r) => r.stage === "open" || (r.title.startsWith("결정 대기:") && r.stage !== "done"))
    .map((r) => ({ id: r.id, appId: r.appId, stage: r.stage, title: requestTitle(r) }));
}

export function groupTodosByApp(docTodos, apps) {
  const folders = apps.filter((app) => app.folder).sort((a, b) => b.folder.length - a.folder.length);
  return Map.groupBy(docTodos, (doc) => doc.appId ?? folders.find((app) => doc.file.startsWith(app.folder + "/"))?.id);
}

export function completedTodo(docs, title) {
  const matches = docs.filter((todo) => todo.title === title);
  return matches.length > 0 && matches.every((todo) => todo.done) ? matches[0] : null;
}

// movedApps는 collectMovedTodos가 문서를 읽은 앱이다. 그 앱의 할 일은 appId로 묶는다.
export function compare(docTodos, journal, movedApps = new Set()) {
  const problems = [];
  const docsByApp = groupTodosByApp(docTodos, journal.apps);
  // 폴더를 비운 앱 중 이 머신에서 문서를 읽지 못한 앱은 대조할 문서가 없다.
  const elsewhere = new Set(journal.apps.filter((app) => !app.folder && !movedApps.has(app.id)).map((app) => app.id));
  for (const record of journalTodos(journal).filter((r) => !elsewhere.has(r.appId))) {
    const docs = docsByApp.get(record.appId) ?? [];
    const doc = completedTodo(docs, record.title);
    if (doc) problems.push({ kind: "journal-behind", record, doc });
    else if (!docs.some((todo) => todo.title === record.title)) problems.push({ kind: "doc-missing", record });
  }
  const done = journal.records.filter((record) => !record.deleted && record.kind === "request" && record.stage === "done");
  for (const [appId, records] of Map.groupBy(done, (record) => record.appId)) {
    const titles = new Set(records.map(requestTitle));
    for (const doc of docsByApp.get(appId) ?? []) {
      if (!doc.done && titles.has(doc.title)) problems.push({ kind: "doc-behind", doc });
    }
  }
  return problems;
}

export function readJournal(root) {
  let current = realpathSync(root);
  for (const name of ["apps", "journal", "data", "journal.json"]) {
    current = join(current, name);
    const info = lstatSync(current, { throwIfNoEntry: false });
    if (!info) return null;
    if (info.isSymbolicLink()) throw new Error("기록 경로가 링크입니다.");
  }
  const cli = join(realpathSync(root), "apps", "journal", "src", "cli.mjs");
  if (realpathSync(cli) !== cli) throw new Error("기록 조회 명령이 링크입니다.");
  // 기록 전체가 1MiB(execFileSync 기본 한도)를 넘어 2026-11-28에 ENOBUFS로 멈췄다. 기록은 계속 쌓이므로 넉넉히 둔다.
  return JSON.parse(execFileSync(process.execPath, [cli, "read"], { cwd: root, encoding: "utf8", stdio: "pipe", maxBuffer: 64 * 1024 * 1024 }));
}

// 다른 머신에서 끝내 문서만 완료인 요청을 닫는다. 문서가 상태를 소유하므로 판단 없이 닫을 수 있는 유일한 어긋남이다.
// 2026-11-30과 12-09에 Windows에서 끝낸 할 일 네 건을 개인 Mac에서 손으로 닫은 뒤 넣었다.
// 같은 요청에 이 후속 기록이 이미 있으면(앞선 실행이 단계를 바꾸기 전에 멈춘 경우) 다시 만들지 않는다.
// 작업 ID를 매번 새로 만드는 이유: 기록 도구는 같은 작업 ID와 내용을 앞선 결과로 돌려주므로, 다시 열린 요청을 나중에
// 같은 ID로 닫으면 아무것도 바뀌지 않는다. 쓰기가 실패하면 거기서 멈춘다. 이어 쓰면 revision이 어긋나기 때문이다.
export const closeNoteTitle = "문서 완료를 이 머신 기록에 반영";

export function closeBehind(journal, problems, write, today) {
  let revision = journal.revision;
  const closed = [];
  for (const { record, doc } of problems.filter((problem) => problem.kind === "journal-behind")) {
    try {
      const noted = journal.records.some((r) =>
        !r.deleted && r.kind === "followup" && r.parentId === record.id && r.title === closeNoteTitle);
      if (!noted) {
        revision = write({
          operationId: randomUUID(), expectedRevision: revision, actor: "ai", command: "record.create",
          data: {
            appId: record.appId, kind: "followup", parentId: record.id, title: closeNoteTitle,
            body: `${doc.file}:${doc.line}에서 완료 표시(- [x])를 확인했다.`,
            authority: "verified", stage: "done", source: `${doc.file}:${doc.line}`, occurredOn: today,
          },
        }).revision;
      }
      revision = write({
        operationId: randomUUID(), expectedRevision: revision, actor: "ai", command: "record.update",
        data: { id: record.id, patch: { stage: "done" } },
      }).revision;
      closed.push(record);
    } catch (error) {
      return { closed, failed: { record, error } };
    }
  }
  return { closed, failed: null };
}

function writeJournal(root, payload) {
  const cli = join(realpathSync(root), "apps", "journal", "src", "cli.mjs");
  return JSON.parse(execFileSync(process.execPath, [cli, "write"], {
    cwd: root, input: JSON.stringify(payload), encoding: "utf8", stdio: "pipe", maxBuffer: 64 * 1024 * 1024,
  }));
}

// 기록의 occurredOn은 사용자 시간대의 날짜로 적는다(apps/journal/docs/agent.md).
function localDate(now = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const problemText = {
  "doc-missing": (p) => `이 머신 기록의 ${p.record.stage} 요청이 문서에 없음: [${p.record.appId}] ${p.record.title} (기록 ${p.record.id.slice(0, 8)})`,
  "journal-behind": (p) => `문서는 완료, 이 머신 기록은 ${p.record.stage}: ${p.record.title} (${p.doc.file}:${p.doc.line}, 기록 ${p.record.id.slice(0, 8)})`,
  "doc-behind": (p) => `이 머신 기록은 완료, 문서는 열림: ${p.doc.title} (${p.doc.file}:${p.doc.line})`,
};

// --json의 출력. journal이 null이면 이 머신에 기록 데이터가 없어 대조하지 않은 것이고, 어긋남 0건과 다르다.
// 거울(tools/mirror)이 이 출력으로 머신별 할 일을 만든다. 필드를 바꾸면 거울의 forme_todos 읽기도 함께 고친다.
function jsonReport(docTodos, shown, journal, problems) {
  return {
    open: docTodos.filter((todo) => !todo.done).length,
    done: docTodos.filter((todo) => todo.done).length,
    todos: shown,
    journal: journal ? { revision: journal.revision } : null,
    problems: problems.map((problem) => ({
      kind: problem.kind,
      text: problemText[problem.kind](problem),
      title: problem.record?.title ?? problem.doc.title,
      file: problem.doc?.file ?? null,
      line: problem.doc?.line ?? null,
      recordId: problem.record?.id ?? null,
    })),
  };
}

function main(args) {
  const usage = "사용법: node scripts/todos.mjs [--all] [--json] [--close-behind | --docs-only]";
  const unknown = args.filter((arg) => !["--all", "--json", "--docs-only", "--close-behind"].includes(arg));
  if (unknown.length > 0) {
    console.error(`알 수 없는 인자: ${unknown.join(" ")}\n${usage}`);
    return 2;
  }
  const closing = args.includes("--close-behind");
  if (closing && args.includes("--docs-only")) {
    console.error(`--close-behind는 --docs-only와 함께 쓸 수 없습니다.\n${usage}`);
    return 2;
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const moved = collectMovedTodos(root);
  const docTodos = [...collectDocTodos(root), ...moved.todos];
  const shown = args.includes("--all") ? docTodos : docTodos.filter((todo) => !todo.done);
  let journal = null;
  let journalError;
  try {
    if (!args.includes("--docs-only")) journal = readJournal(root);
  } catch {
    journalError = "이 머신의 기록을 읽지 못해 문서와 대조하지 못했습니다.";
  }
  let problems = journal ? compare(docTodos, journal, moved.apps) : [];
  const closeLines = [];
  let closeError;
  if (closing && journal && problems.some((problem) => problem.kind === "journal-behind")) {
    const result = closeBehind(journal, problems, (payload) => writeJournal(root, payload), localDate());
    for (const record of result.closed) closeLines.push(`  닫음: ${record.title} (기록 ${record.id.slice(0, 8)})`);
    if (result.failed) {
      const detail = result.failed.error.stderr?.trim() || result.failed.error.message;
      closeError = `닫지 못함: ${result.failed.record.title} (기록 ${result.failed.record.id.slice(0, 8)}): ${detail}`;
      closeLines.push(`  ${closeError}`);
    }
    try {
      journal = readJournal(root);
      if (journal) problems = compare(docTodos, journal, moved.apps);
    } catch {
      journal = null;
    }
    if (!journal) journalError = "반영 후 이 머신 기록을 다시 읽지 못했습니다.";
  }
  if (args.includes("--json")) {
    console.log(JSON.stringify({ ...jsonReport(docTodos, shown, journal, problems), journalError, closeError }, null, 2));
    return journalError || closeError || problems.length > 0 ? 1 : 0;
  }
  const lines = [`문서의 할 일 ${docTodos.filter((t) => !t.done).length}개 열림, ${docTodos.filter((t) => t.done).length}개 완료`];
  for (const todo of shown) lines.push(`  [${todo.done ? "완료" : "열림"}] ${todo.title} (${todo.file}:${todo.line})`);
  if (closeLines.length > 0) lines.push("", "문서는 완료인 이 머신 기록 닫기", ...closeLines);
  if (!journal) {
    if (!args.includes("--docs-only")) lines.push("", journalError ?? "이 머신에 기록 도구 데이터가 없어 대조하지 않았습니다.");
    console.log(lines.join("\n"));
    return journalError ? 1 : 0;
  }
  lines.push("", problems.length === 0 ? `기록 대조: 어긋남 없음 (revision ${journal.revision})` : `기록 대조: 어긋남 ${problems.length}개`);
  for (const problem of problems) lines.push(`  ${problemText[problem.kind](problem)}`);
  console.log(lines.join("\n"));
  return closeError || problems.length > 0 ? 1 : 0;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}

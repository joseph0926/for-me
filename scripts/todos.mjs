#!/usr/bin/env node
// 저장소 문서의 할 일과 이 머신 기록 도구의 열린 요청을 대조한다.
// 읽기만 한다. 할 일의 상태는 Git으로 나뉘는 문서가 소유하고, 기록 도구(apps/journal/data, Git 제외)는 머신마다 따로라서
// 한 머신에서 끝낸 일이 다른 머신 기록에는 열린 채 남는다. 규칙은 docs/development.md의 "할 일"이 소유한다.
import { execFileSync } from "node:child_process";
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

// movedApps는 collectMovedTodos가 문서를 읽은 앱이다. 그 앱의 할 일은 appId로 묶는다.
export function compare(docTodos, journal, movedApps = new Set()) {
  const problems = [];
  const folders = journal.apps.filter((app) => app.folder).sort((a, b) => b.folder.length - a.folder.length);
  const docsByApp = Map.groupBy(docTodos, (doc) => doc.appId ?? folders.find((app) => doc.file.startsWith(app.folder + "/"))?.id);
  // 폴더를 비운 앱 중 이 머신에서 문서를 읽지 못한 앱은 대조할 문서가 없다.
  const elsewhere = new Set(journal.apps.filter((app) => !app.folder && !movedApps.has(app.id)).map((app) => app.id));
  for (const record of journalTodos(journal).filter((r) => !elsewhere.has(r.appId))) {
    const doc = docsByApp.get(record.appId)?.find((todo) => todo.title === record.title);
    if (!doc) problems.push({ kind: "doc-missing", record });
    else if (doc.done) problems.push({ kind: "journal-behind", record, doc });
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
  const unknown = args.filter((arg) => !["--all", "--json", "--docs-only"].includes(arg));
  if (unknown.length > 0) {
    console.error(`알 수 없는 인자: ${unknown.join(" ")}\n사용법: node scripts/todos.mjs [--all] [--json] [--docs-only]`);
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
  const problems = journal ? compare(docTodos, journal, moved.apps) : [];
  if (args.includes("--json")) {
    console.log(JSON.stringify({ ...jsonReport(docTodos, shown, journal, problems), journalError }, null, 2));
    return journalError || problems.length > 0 ? 1 : 0;
  }
  const lines = [`문서의 할 일 ${docTodos.filter((t) => !t.done).length}개 열림, ${docTodos.filter((t) => t.done).length}개 완료`];
  for (const todo of shown) lines.push(`  [${todo.done ? "완료" : "열림"}] ${todo.title} (${todo.file}:${todo.line})`);
  if (!journal) {
    if (!args.includes("--docs-only")) lines.push("", journalError ?? "이 머신에 기록 도구 데이터가 없어 대조하지 않았습니다.");
    console.log(lines.join("\n"));
    return journalError ? 1 : 0;
  }
  lines.push("", problems.length === 0 ? `기록 대조: 어긋남 없음 (revision ${journal.revision})` : `기록 대조: 어긋남 ${problems.length}개`);
  for (const problem of problems) lines.push(`  ${problemText[problem.kind](problem)}`);
  console.log(lines.join("\n"));
  return problems.length > 0 ? 1 : 0;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}

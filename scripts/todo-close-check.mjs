#!/usr/bin/env node
// Claude Code와 Codex의 파일 편집 직후 훅(PostToolUse). 문서의 할 일을 `- [x]`로 닫았는데 이 머신 기록에 같은
// 제목의 요청이 끝나지 않은 채 남아 있으면, 같은 제목이 모두 닫혔을 때만 대조 후보를 알린다.
// 2026-12-06 today-ref에서 문서만 닫고 기록을 두어 어긋났고, 대조가 끊겨 있어 12-07에야 드러났다.
// todos.mjs의 대조는 시작 전 요청만 보지만, 여기서는 닫는 순간이라 진행 중이나 대기 중인 요청도 알린다.
// 알릴 것이 없거나 확인하지 못하면 종료 코드 0으로 아무것도 막지 않는다. 알릴 때만 종료 코드 2와 stderr로 AI에게 보인다
// (두 제품 모두 이 방식을 문서로 지원한다. Codex는 learn.chatgpt.com/docs/hooks, 2026-12-07 확인).
// 규칙은 docs/development.md의 "할 일"이 소유한다.
import { readFileSync, realpathSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  collectDocTodos, collectMovedTodos, completedTodo, groupTodosByApp,
  movedAppDocs, parseTodoLine, readJournal, requestTitle,
} from "./todos.mjs";

function doneTitles(text) {
  return new Set(text.split(/\r?\n/).map(parseTodoLine).filter((todo) => todo?.done).map((todo) => todo.title));
}

function newlyDone(pairs) {
  const closed = new Set();
  for (const { before, after } of pairs) {
    const already = doneTitles(before);
    for (const title of doneTitles(after)) if (!already.has(title)) closed.add(title);
  }
  return closed;
}

// Claude Code의 Edit, MultiEdit, Write 입력에서 이번 편집으로 닫힌 할 일의 제목.
// Write는 이전 내용을 받지 않으므로 파일 안의 닫힌 할 일 전부다.
export function closedTitles(toolInput) {
  const edits = Array.isArray(toolInput.edits)
    ? toolInput.edits
    : [{ old_string: toolInput.old_string, new_string: toolInput.new_string ?? toolInput.content }];
  return newlyDone(edits.map((edit) => ({ before: edit.old_string ?? "", after: edit.new_string ?? "" })));
}

// Codex apply_patch 본문(tool_input.command)에서 파일마다 이번 편집으로 닫힌 할 일의 제목.
// 지운 줄(-)과 더한 줄(+)만 비교하고 문맥 줄은 보지 않는다. 옮긴 파일은 새 경로로 본다.
export function patchClosedTitles(patch) {
  const files = [];
  let current = null;
  for (const line of patch.split(/\r?\n/)) {
    const header = line.match(/^\*\*\* (Add|Update|Delete) File: (.+)$/);
    if (header) {
      current = header[1] === "Delete" ? null : { path: header[2].trim(), before: [], after: [] };
      if (current) files.push(current);
    } else if (current && line.startsWith("*** Move to: ")) {
      current.path = line.slice("*** Move to: ".length).trim();
    } else if (current && line.startsWith("-")) {
      current.before.push(line.slice(1));
    } else if (current && line.startsWith("+")) {
      current.after.push(line.slice(1));
    }
  }
  return files.map((file) => ({
    path: file.path,
    titles: newlyDone([{ before: file.before.join("\n"), after: file.after.join("\n") }]),
  }));
}

// file은 이 저장소 기준 경로다. 옮긴 앱의 문서는 movedAppDocs로, 나머지는 기록에 등록된 앱 폴더로 앱을 정한다.
export function unfinishedRequests(journal, file, titles, docs, moved = movedAppDocs) {
  const folders = journal.apps.filter((app) => app.folder).sort((a, b) => b.folder.length - a.folder.length);
  const appId = moved.find((doc) => doc.file === file)?.appId ?? folders.find((app) => file.startsWith(app.folder + "/"))?.id;
  if (!appId) return [];
  const appDocs = groupTodosByApp(docs, journal.apps).get(appId) ?? [];
  return journal.records.filter((record) =>
    !record.deleted && record.kind === "request" && record.appId === appId && record.stage !== "done" &&
    titles.has(requestTitle(record)) && completedTodo(appDocs, requestTitle(record)));
}

export function message(records) {
  const lines = records.map((r) => `- ${requestTitle(r)} (기록 ${r.id}, 지금 ${r.stage})`);
  return [
    "완료 대조 후보입니다. 같은 앱의 동일 요청인지 확인하고 같은 제목의 열린 항목이 없을 때만 기록 절차에 따라 완료로 바꾸세요.",
    "명령: node ~/dev/p/for-me/apps/journal/src/cli.mjs write, command record.update, data {id, patch: {stage: \"done\"}}",
    ...lines,
  ].join("\n");
}

// 훅 입력에서 편집한 파일과 닫힌 제목. Codex는 파일 편집을 tool_name "apply_patch"로 보낸다.
export function editedTodos(input) {
  const toolInput = input.tool_input ?? {};
  if (input.tool_name === "apply_patch") {
    return typeof toolInput.command === "string" ? patchClosedTitles(toolInput.command) : [];
  }
  return typeof toolInput.file_path === "string" ? [{ path: toolInput.file_path, titles: closedTitles(toolInput) }] : [];
}

function main() {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const edits = editedTodos(input).filter((edit) => edit.path.endsWith(".md") && edit.titles.size > 0);
  if (edits.length === 0) return 0;
  const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  const journal = readJournal(root);
  if (!journal) return 0;
  const docs = [...collectDocTodos(root), ...collectMovedTodos(root).todos];
  const records = new Set();
  for (const edit of edits) {
    let file;
    try {
      file = relative(root, realpathSync(resolve(input.cwd ?? ".", edit.path))).replaceAll("\\", "/");
    } catch {
      continue;
    }
    for (const record of unfinishedRequests(journal, file, edit.titles, docs)) records.add(record);
  }
  if (records.size === 0) return 0;
  console.error(message([...records]));
  return 2;
}

if (import.meta.main) {
  try {
    process.exitCode = main();
  } catch {
    // 기록을 읽지 못해도 편집은 막지 않는다. 거울과 todos.mjs의 대조가 뒤에서 다시 잡는다.
    process.exitCode = 0;
  }
}

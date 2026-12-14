// 읽을거리 파일(`scripts/reading-notes.mjs`가 남김)의 한 건과 그것을 화면 줄로 바꾸는 계산.

export type OutsideLine = { line: number; names: string[]; text: string };

export type Note = {
  id: string;
  at: string;
  file: string;
  startLine: number;
  endLine: number;
  kind: string;
  why: string;
  code: string[];
  /** 마지막 커밋과 비교해 바뀐 줄 번호. 비교하지 못한 읽을거리는 null이다. */
  changedLines: number[] | null;
  /** 조각 안에서 쓰였지만 조각 밖에서 선언된 이름의 선언 줄. */
  outside: OutsideLine[];
};

const kindLabels: Record<string, string> = {
  unsure: "가장 자신 없는 곳",
  design: "설계가 갈린 곳",
  wrong: "결과가 틀렸다고 한 곳",
};

export function kindLabel(kind: string): string {
  return kindLabels[kind] ?? kind;
}

const isLineNumber = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1;
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function parseOutside(value: unknown): OutsideLine | null {
  if (typeof value !== "object" || value === null) return null;
  const { line, names, text } = value as Record<string, unknown>;
  if (!isLineNumber(line) || !isStrings(names) || typeof text !== "string") return null;
  return { line, names, text };
}

export function parseNote(value: unknown): Note | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const { id, at, file, startLine, endLine, kind, why, code, changedLines, outside } = record;
  if (typeof id !== "string" || id === "" || typeof at !== "string" || typeof file !== "string") return null;
  if (typeof kind !== "string" || typeof why !== "string") return null;
  if (!isLineNumber(startLine) || !isLineNumber(endLine) || !isStrings(code)) return null;
  if (endLine - startLine + 1 !== code.length) return null;
  const changed = Array.isArray(changedLines) && changedLines.every(isLineNumber) ? changedLines : null;
  // 선언 줄을 붙이기 전에 남긴 읽을거리에는 outside가 없다. 하나가 깨져도 나머지 줄은 보여 준다.
  const outsideLines = Array.isArray(outside) ? outside.map(parseOutside).filter((line) => line !== null) : [];
  return { id, at, file, startLine, endLine, kind, why, code, changedLines: changed, outside: outsideLines };
}

/** 모양이 맞는 읽을거리만 골라 새것이 앞에 오게 돌려준다. */
export function parseNotes(values: unknown): Note[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const notes: Note[] = [];
  for (const value of values) {
    const note = parseNote(value);
    if (!note || seen.has(note.id)) continue;
    seen.add(note.id);
    notes.push(note);
  }
  return notes.reverse();
}

export type CodeRow =
  /** 줄 번호가 건너뛰는 자리. hiddenLines는 그 사이에서 보여 주지 않은 줄 수다. */
  | { type: "gap"; key: string; hiddenLines: number }
  | { type: "outside"; line: number; text: string; names: string[] }
  | { type: "code"; line: number; text: string; changed: boolean };

/** 조각과 조각 밖 선언 줄을 줄 번호 순으로 늘어놓고, 줄 번호가 건너뛰는 자리에 빈칸 표시를 넣는다. */
export function codeRows(note: Note): CodeRow[] {
  const changed = new Set(note.changedLines ?? []);
  const inSnippet = (line: number) => line >= note.startLine && line <= note.endLine;
  const lines: Exclude<CodeRow, { type: "gap" }>[] = [
    ...note.outside
      .filter((outside) => !inSnippet(outside.line))
      .map((outside) => ({ type: "outside" as const, ...outside })),
    ...note.code.map((text, index) => {
      const line = note.startLine + index;
      return { type: "code" as const, line, text, changed: changed.has(line) };
    }),
  ].sort((a, b) => a.line - b.line);

  const rows: CodeRow[] = [];
  lines.forEach((row, index) => {
    const previous = lines[index - 1];
    const hiddenLines = previous ? row.line - previous.line - 1 : 0;
    if (hiddenLines > 0) rows.push({ type: "gap", key: `gap-${row.line}`, hiddenLines });
    rows.push(row);
  });
  return rows;
}

export type TextPart = { text: string; name: boolean };

/** 선언 줄에서 조각이 쓰는 이름만 따로 떼어 낸다. 더 긴 이름의 일부로 들어간 글자는 이름으로 보지 않는다. */
export function nameParts(text: string, names: string[]): TextPart[] {
  const wanted = new Set(names);
  const parts: TextPart[] = [];
  let plain = "";
  for (const token of text.split(/([\w$]+)/)) {
    if (!wanted.has(token)) {
      plain += token;
      continue;
    }
    if (plain) parts.push({ text: plain, name: false });
    plain = "";
    parts.push({ text: token, name: true });
  }
  if (plain) parts.push({ text: plain, name: false });
  return parts;
}

/** "이 부분 묻기"가 복사하는 글자. 에이전트 대화에 붙여 넣으면 그 자리를 가리킨다. */
export function askText(note: Note): string {
  return `${note.file}:${note.startLine}-${note.endLine}`;
}

export function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

const twoDigits = (value: number) => String(value).padStart(2, "0");

function noteTime(at: string, now: Date) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return { day: "날짜 미상", time: at, label: at };
  const time = `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
  const monthDay = `${date.getMonth() + 1}월 ${date.getDate()}일`;
  const day = date.getFullYear() === now.getFullYear() ? monthDay : `${date.getFullYear()}년 ${monthDay}`;
  const label = date.toDateString() === now.toDateString() ? time : `${day} ${time}`;
  return { day, time, label };
}

export function timeLabel(at: string, now: Date): string {
  return noteTime(at, now).label;
}

/** 맨 위 항목이 앱이 따라가는 최신 기록이다. 시각으로 다시 정렬하지 않고 이웃한 날짜만 묶는다. */
export function historyGroups(notes: Note[], now: Date) {
  const groups: { day: string; entries: { note: Note; time: string }[] }[] = [];
  for (const note of notes) {
    const { day, time } = noteTime(note.at, now);
    let group = groups.at(-1);
    if (group?.day !== day) {
      group = { day, entries: [] };
      groups.push(group);
    }
    group.entries.push({ note, time });
  }
  return groups;
}

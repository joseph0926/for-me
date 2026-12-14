// 개발 서버를 앱 밖 브라우저에서 열 때 쓰는 가짜 연결. main.tsx가 개발 모드에서만 불러오므로 앱 번들에는 들어가지 않는다.
// 주소의 ?fixture= 값으로 화면 상태를 고른다. 화면 검사(states.json)가 이 값으로 상태를 만든다.

const fixtures = ["many", "one", "empty", "error", "arrive"] as const;
type Fixture = (typeof fixtures)[number];

/** arrive에서 새 읽을거리가 오기까지의 시간. 화면 검사가 그 전에 지난 읽을거리를 고를 수 있어야 한다. */
const arriveAfterMs = 2500;

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const readingLog = {
  type: "note",
  id: "preview-reading-log",
  at: minutesAgo(4),
  file: "apps/agent-workspace/src/useReadingLog.ts",
  startLine: 22,
  endLine: 33,
  kind: "unsure",
  why: "창이 다른 창에 가려지는 순간 읽은 시간이 멈추는지는 확인하지 못했다",
  code: [
    "    const end = () => {",
    "      if (!view) return;",
    "      view = advance(view, performance.now());",
    "      save();",
    "      view = null;",
    "    };",
    "    const followVisibility = () => {",
    '      if (document.visibilityState !== "visible") end();',
    "      else if (!view) view = beginView(noteId, crypto.randomUUID(), new Date().toISOString(), performance.now());",
    "    };",
    "",
    "    followVisibility();",
  ],
  changedLines: [24, 25, 29, 30],
  outside: [
    { line: 3, names: ["advance", "beginView"], text: 'import { advance, beginView, report, reportDue, tickMs, type View } from "./reading.ts";' },
    { line: 11, names: ["save"], text: "    const save = () => {" },
    { line: 34, names: ["step"], text: "    const timer = setInterval(step, tickMs);" },
  ],
};

const declarations = {
  type: "note",
  id: "preview-declarations",
  at: minutesAgo(130),
  file: "scripts/reading-notes.mjs",
  startLine: 135,
  endLine: 142,
  kind: "design",
  why: "조각 밖 선언을 찾을 때 문법을 해석하지 않고 선언 낱말만 본다",
  code: [
    "function declaredNames(line) {",
    "  const names = [];",
    "  for (const word of declarationWords) {",
    "    const found = line.match(new RegExp(`\\\\b${word}\\\\s+([A-Za-z_$][\\\\w$]*)`));",
    "    if (found) names.push(found[1]);",
    "  }",
    "  return names;",
    "}",
  ],
  changedLines: [137, 138, 139],
  outside: [{ line: 107, names: ["declarationWords"], text: 'const declarationWords = ["const", "let", "function", "class"];' }],
};

const watcher = {
  type: "note",
  id: "preview-watcher",
  at: minutesAgo(60 * 27),
  file: "apps/agent-workspace/src-tauri/src/notes.rs",
  startLine: 58,
  endLine: 65,
  kind: "wrong",
  why: "파일 크기와 고친 시각이 같으면 내용이 바뀌어도 변화를 놓친다",
  code: [
    "    pub fn poll(&mut self, dir: &Path) -> Option<Change> {",
    "        let now = stamp(dir);",
    "        if now == self.stamp {",
    "            return None;",
    "        }",
    "        self.stamp = now;",
    "        let count = load(dir).len();",
    "        let added = count > self.count;",
  ],
  changedLines: null,
  outside: [],
};

const arriving = {
  type: "note",
  id: "preview-arriving",
  at: minutesAgo(0),
  file: "apps/agent-workspace/src/App.tsx",
  startLine: 14,
  endLine: 17,
  kind: "design",
  why: "가장 새 읽을거리를 고르면 고른 것을 지우고 다시 새것을 따라간다",
  code: [
    "  const pick = (note: Note) => {",
    "    setPickedId(note.id === latest?.id ? null : note.id);",
    "    window.scrollTo({ top: 0 });",
    "  };",
  ],
  changedLines: [15],
  outside: [],
};

const startingNotes: Record<Fixture, unknown[]> = {
  many: [watcher, declarations, readingLog],
  arrive: [watcher, declarations, readingLog],
  one: [readingLog],
  empty: [],
  error: [],
};

const isFixture = (value: string | null): value is Fixture => fixtures.includes(value as Fixture);

export function installPreviewBackend(requested: string | null) {
  const fixture = isFixture(requested) ? requested : "many";
  let notes = startingNotes[fixture];
  const changeHandlers = new Set<() => void>();

  if (fixture === "arrive") {
    setTimeout(() => {
      notes = [...notes, arriving];
      for (const handler of changeHandlers) handler();
    }, arriveAfterMs);
  }

  window.__TAURI__ = {
    core: {
      async invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
        if (command === "load_definition") {
          const trail = args?.trail as { name: string }[];
          if (args?.noteId !== readingLog.id) return null as T;
          if (trail.at(-1)?.name === "report") {
            return {
              file: "apps/agent-workspace/src/reading.ts",
              line: 40,
              lines: ["export function report(view: View, at: string) {", "  return { view, at };", "}"],
              truncated: false,
            } as T;
          }
          if (trail.at(-1)?.name !== "save") return null as T;
          return {
            file: readingLog.file,
            line: 11,
            lines: [
              "    const save = () => {",
              "      if (!view) return;",
              "      const result = report(view, new Date().toISOString());",
              "      view = result.view;",
              "      if (result.record) recordView(result.record).catch(console.error);",
              "    };",
            ],
            truncated: false,
          } as T;
        }
        // 앱의 Rust 명령은 실패를 글자 그대로 돌려준다. Error로 감싸면 화면에 "Error: "가 붙어 앱과 달라진다.
        if (command === "load_notes" && fixture === "error") return Promise.reject("읽을거리 파일을 읽지 못했습니다.");
        return (command === "load_notes" ? notes : undefined) as T;
      },
    },
    event: {
      async listen(_event, handler) {
        changeHandlers.add(handler);
        return () => changeHandlers.delete(handler);
      },
    },
  };
}

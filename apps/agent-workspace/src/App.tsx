import { useEffect, useState } from "react";
import "@fontsource/ibm-plex-sans-kr/400.css";
import "@fontsource/ibm-plex-sans-kr/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import { askText, codeRows, fileName, kindLabel, nameParts, timeLabel, type CodeRow, type Note } from "./notes.ts";
import { highlight } from "./syntax.ts";
import { useNotes } from "./useNotes.ts";
import { useReadingLog } from "./useReadingLog.ts";

export function App() {
  const { notes, error, loaded } = useNotes();
  // 고르지 않았으면 가장 새 읽을거리를 따라간다. 새것이 오면 창 내용이 그것으로 바뀐다.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const latest = notes[0] ?? null;
  const current = notes.find((note) => note.id === pickedId) ?? latest;
  useReadingLog(current?.id ?? null);

  // 보던 것이 새 읽을거리로 바뀔 때만 들어오는 움직임을 준다. 처음 읽어 온 것과 목록에서 고른 것은 바로 보여 준다.
  const [seenLatestId, setSeenLatestId] = useState<string | null>(null);
  const [arrivedId, setArrivedId] = useState<string | null>(null);
  if (latest && latest.id !== seenLatestId) {
    setSeenLatestId(latest.id);
    setArrivedId(seenLatestId !== null && pickedId === null ? latest.id : null);
  }

  const pick = (note: Note) => {
    setPickedId(note.id === latest?.id ? null : note.id);
    window.scrollTo({ top: 0 });
  };

  const showHistory = notes.length > 1 && current !== null;

  return (
    <div className="app" data-has-history={showHistory}>
      <main>
        {error && <p className="error">{error}</p>}
        {current ? (
          <NoteView key={current.id} note={current} arrived={current.id === arrivedId} />
        ) : (
          loaded && !error && <p className="empty">아직 읽을거리가 없습니다.</p>
        )}
      </main>
      {showHistory && <History notes={notes} currentId={current.id} onPick={pick} />}
    </div>
  );
}

function NoteView({ note, arrived }: { note: Note; arrived: boolean }) {
  const rows = codeRows(note);
  const directoryEnd = note.file.lastIndexOf("/") + 1;

  return (
    <article className="note" data-arrived={arrived}>
      <header className="note-head">
        <p className="note-meta">
          <span className="kind">{kindLabel(note.kind)}</span>
          <time dateTime={note.at}>{timeLabel(note.at, new Date())}</time>
        </p>
        <h1>{note.why}</h1>
        <div className="note-place">
          <p className="place">
            <span className="path">
              <span className="path-directory">{note.file.slice(0, directoryEnd)}</span>
              <span className="path-file">{askText(note).slice(directoryEnd)}</span>
            </span>
            <ChangeSummary note={note} rows={rows} />
          </p>
          <AskButton note={note} />
        </div>
      </header>
      <div className="code" role="group" aria-label="코드">
        <ol>
          {rows.map((row) => (
            <CodeLine key={row.type === "gap" ? row.key : row.line} row={row} file={note.file} />
          ))}
        </ol>
      </div>
    </article>
  );
}

function ChangeSummary({ note, rows }: { note: Note; rows: CodeRow[] }) {
  if (note.changedLines === null) {
    return <span className="change-summary">마지막 커밋과 비교하지 못해 바뀐 줄 표시가 없습니다.</span>;
  }
  const changedCount = rows.filter((row) => row.type === "code" && row.changed).length;
  if (changedCount === 0) return <span className="change-summary">바뀐 줄 없음</span>;
  return (
    <span className="change-summary" data-changed="true">
      {changedCount}줄 바뀜
    </span>
  );
}

type CopyState = "idle" | "copied" | "failed";
const copyStates: CopyState[] = ["idle", "copied", "failed"];
const copyLabels: Record<CopyState, string> = {
  idle: "이 부분 묻기",
  copied: "위치 복사됨",
  failed: "복사하지 못함",
};
const copyResultMs = 1600;

function AskButton({ note }: { note: Note }) {
  // before는 직전에 보이던 글자다. 처음에는 없어서 글자가 움직이지 않고 바로 보인다.
  const [copy, setCopy] = useState<{ now: CopyState; before: CopyState | null }>({ now: "idle", before: null });
  const show = (next: CopyState) => setCopy((previous) => ({ now: next, before: previous.now }));

  useEffect(() => {
    if (copy.now === "idle") return;
    const timer = setTimeout(() => show("idle"), copyResultMs);
    return () => clearTimeout(timer);
  }, [copy]);

  const ask = () => {
    navigator.clipboard.writeText(askText(note)).then(
      () => show("copied"),
      () => show("failed"),
    );
  };

  const phaseOf = (state: CopyState) => {
    if (state === copy.now) return copy.before === null || copy.before === state ? "shown" : "in";
    return state === copy.before ? "out" : "hidden";
  };

  return (
    <button type="button" className="ask" onClick={ask}>
      {/* 세 글자를 한 칸에 겹쳐 두어 가장 긴 글자에 맞춘 폭이 유지되고, 바뀔 때 버튼이 움직이지 않는다. */}
      {copyStates.map((state) => (
        <span key={state} className="ask-label" data-phase={phaseOf(state)} aria-hidden={state !== copy.now}>
          {copyLabels[state]}
        </span>
      ))}
    </button>
  );
}

function CodeLine({ row, file }: { row: CodeRow; file: string }) {
  if (row.type === "gap") {
    return (
      <li className="gap">
        <span className="gap-label">{row.hiddenLines}줄 건너뜀</span>
      </li>
    );
  }
  if (row.type === "outside") {
    return (
      <li className="outside">
        <span className="line-number">{row.line}</span>
        <code>
          {nameParts(row.text, row.names).map((part, index) =>
            part.name ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>,
          )}
        </code>
      </li>
    );
  }
  return (
    <li className={row.changed ? "changed" : undefined}>
      <span className="line-number">{row.line}</span>
      <code>
        {highlight(row.text, file).map((token, index) =>
          token.kind === "plain" ? token.text : (
            <span key={index} className={`token-${token.kind}`}>
              {token.text}
            </span>
          ),
        )}
      </code>
    </li>
  );
}

function History({ notes, currentId, onPick }: { notes: Note[]; currentId: string; onPick: (note: Note) => void }) {
  return (
    <nav className="history">
      <h2>전체 {notes.length}건</h2>
      <ol>
        {notes.map((note) => (
          <li key={note.id}>
            <button type="button" aria-current={note.id === currentId} onClick={() => onPick(note)}>
              <span className="history-head">
                <span className="history-file" title={note.file}>
                  {fileName(note.file)}:{note.startLine}-{note.endLine}
                </span>
                <time dateTime={note.at}>{timeLabel(note.at, new Date())}</time>
              </span>
              <span className="history-why">{note.why}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

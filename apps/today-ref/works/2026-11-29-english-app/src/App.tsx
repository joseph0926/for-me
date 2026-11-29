import { useReducer, useState } from "react";

import { today, type Word } from "./data";
import { addDays } from "./schedule";
import { Home, type Task } from "./screens/Home";
import { ReadingSession } from "./screens/ReadingSession";
import { Record } from "./screens/Record";
import { WordSession } from "./screens/WordSession";
import { dueWords, initialState, studyReducer, wordFromPassage } from "./study";
import { Icon } from "./ui";

type Tab = "today" | "record";

// 열린 학습. 복습은 여는 순간의 단어 목록을 들고 있어 채점으로 목록이 바뀌어도 문제가 흔들리지 않는다.
type Session = { task: "review"; words: Word[] } | { task: "reading" } | { task: "learn"; words: Word[]; fillers: Word[] };

export function App() {
  const [state, dispatch] = useReducer(studyReducer, initialState);
  const [tab, setTab] = useState<Tab>("today");
  const [session, setSession] = useState<Session | null>(null);

  function start(task: Task) {
    if (task === "review") setSession({ task, words: dueWords(state) });
    else if (task === "reading") setSession({ task });
    else {
      const fillers = state.words.filter((word) => word.stage >= 3);
      setSession({ task, words: state.picked.slice(0, 3).map(wordFromPassage), fillers });
    }
  }

  const close = () => setSession(null);

  if (session?.task === "review") {
    return (
      <WordSession
        mode="review"
        words={session.words}
        onGrade={(wordId, grade) => dispatch({ type: "graded", wordId, grade })}
        onFinish={(seconds, count) => {
          dispatch({ type: "reviewFinished", seconds, count });
          close();
        }}
        onClose={close}
      />
    );
  }
  if (session?.task === "learn") {
    return (
      <WordSession
        mode="learn"
        words={session.words}
        fillers={session.fillers}
        onFinish={(seconds, results) => {
          const learned = results.map(({ word }) => ({ ...word, stage: 1, due: addDays(today, 1) }));
          dispatch({ type: "learnFinished", seconds, learned });
          close();
        }}
        onClose={close}
      />
    );
  }
  if (session?.task === "reading") {
    return (
      <ReadingSession
        picked={state.picked}
        onTogglePick={(token) => dispatch({ type: "togglePick", token })}
        onFinish={(seconds, score) => {
          dispatch({ type: "readingFinished", seconds, score });
          close();
        }}
        onClose={close}
      />
    );
  }

  return (
    <div className="flex h-full flex-col">
      <main className="min-h-0 flex-1">{tab === "today" ? <Home state={state} onStart={start} /> : <Record state={state} />}</main>
      <nav className="flex border-t border-[var(--line)] bg-[var(--surface)]" aria-label="화면">
        <TabButton active={tab === "today"} label="오늘" icon="today" onClick={() => setTab("today")} />
        <TabButton active={tab === "record"} label="기록" icon="chart" onClick={() => setTab("record")} />
      </nav>
    </div>
  );
}

function TabButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: "today" | "chart"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[12px] font-medium ${
        active ? "text-[var(--ink)]" : "text-[var(--muted)]"
      }`}
    >
      <Icon name={icon} className="size-6" />
      {label}
    </button>
  );
}

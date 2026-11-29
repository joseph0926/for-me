import { dueWords, streakDays, type StudyState } from "../study";
import { Icon } from "../ui";

export type Task = "review" | "reading" | "learn";

// 할 일 카드는 r7처럼 그림 없이 제목 한 줄과 남은 수만 둔다. 마친 카드는 남은 수 대신 체크를 단다.
interface TaskCard {
  task: Task;
  title: string;
  count: string;
  done: boolean;
}

function taskCards(state: StudyState): TaskCard[] {
  const cards: TaskCard[] = [
    {
      task: "review",
      title: "단어 복습",
      count: `${dueWords(state).length}개`,
      done: state.reviewDone,
    },
    {
      task: "reading",
      title: "오늘의 지문",
      count: state.log.readingScore === null ? "4문제" : `${state.log.readingScore}/4`,
      done: state.log.passages > 0,
    },
  ];
  if (state.picked.length > 0 || state.learnDone) {
    cards.push({
      task: "learn",
      title: "새 단어 익히기",
      count: `${state.learnDone ? 0 : state.picked.length}개`,
      done: state.learnDone,
    });
  }
  return cards;
}

export function Home({ state, onStart }: { state: StudyState; onStart: (task: Task) => void }) {
  const cards = taskCards(state);
  const doneCount = cards.filter((card) => card.done).length;
  const ratio = doneCount / cards.length;
  const streak = streakDays(state);

  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 pt-4 pb-6">
      <header className="flex items-baseline justify-between">
        <h1 className="text-[28px] font-bold tracking-[-0.02em]">오늘</h1>
        {/* 기록 화면과 같은 "N일 연속" 순서로 쓴다 */}
        <p className="text-[15px] font-medium text-[var(--muted)]">
          <span className="font-bold text-[var(--ink)] tabular-nums">{streak}</span>일 연속
        </p>
      </header>

      <section className="mt-6 flex items-center gap-4" aria-label="오늘 진행">
        <ProgressRing ratio={ratio} />
        <div>
          <p className="text-[14px] text-[var(--muted)]">오늘 할 일</p>
          <p className="text-[24px] font-bold tabular-nums">
            {doneCount} <span className="text-[var(--muted)]">/ {cards.length}</span>
          </p>
        </div>
      </section>

      <ul className="mt-7 space-y-3">
        {cards.map((card) => (
          <li key={card.task}>
            <button
              type="button"
              onClick={() => onStart(card.task)}
              disabled={card.done}
              className="flex w-full items-center gap-3 rounded-work bg-[var(--card)] px-4 py-5 text-left transition-[background-color,scale] duration-[120ms] ease-out active:scale-[0.98] active:bg-[var(--backdrop)] disabled:bg-transparent"
            >
              <span className="min-w-0 flex-1 text-[20px] font-bold tracking-[-0.01em]">{card.title}</span>
              {card.done ? (
                <span className="grid size-8 place-items-center rounded-full bg-[var(--right-soft)] text-[var(--right)]">
                  <Icon name="check" className="size-5" />
                  <span className="sr-only">마침</span>
                </span>
              ) : (
                <span className="rounded-work bg-accent px-2.5 py-1 text-[14px] font-bold text-[var(--on-accent)] tabular-nums">
                  {card.count}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProgressRing({ ratio }: { ratio: number }) {
  const radius = 22;
  const length = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 56 56" className="size-14 -rotate-90" aria-hidden="true">
      <circle cx="28" cy="28" r={radius} fill="none" stroke="var(--backdrop)" strokeWidth="6" />
      <circle
        cx="28"
        cy="28"
        r={radius}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - ratio)}
        style={{ transition: "stroke-dashoffset 220ms cubic-bezier(0.2, 0.9, 0.3, 1)" }}
      />
    </svg>
  );
}

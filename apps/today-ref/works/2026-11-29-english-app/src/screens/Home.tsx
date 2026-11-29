import { motion } from "motion/react";

import { draw, rise, stagger } from "../motion";
import { dueWords, streakDays, studiedToday, type StudyState } from "../study";
import { Icon } from "../ui";

export type Task = "review" | "reading" | "learn";

// 할 일 카드는 r7처럼 그림 없이 제목 한 줄과 남은 수만 둔다. 마친 카드는 남은 수 대신 체크를 단다.
interface TaskCard {
  task: Task;
  title: string;
  amount: number;
  unit: string;
  done: boolean;
}

function taskCards(state: StudyState): TaskCard[] {
  const cards: TaskCard[] = [
    { task: "review", title: "단어 복습", amount: dueWords(state).length, unit: "개", done: state.reviewDone },
    { task: "reading", title: "오늘의 지문", amount: 4, unit: "문제", done: state.log.passages > 0 },
  ];
  if (state.picked.length > 0 || state.learnDone) {
    cards.push({ task: "learn", title: "새 단어 익히기", amount: state.picked.length, unit: "개", done: state.learnDone });
  }
  return cards;
}

// r7처럼 테두리 상자 대신 색이 다른 판을 겹쳐 쌓는다. 다음에 할 일 하나만 노랑(주 단추와 같은 역할),
// 나머지는 먹색과 흰 판으로 번갈아 두고, 마친 일은 바탕에 가까운 판으로 물러난다.
type SlabTone = "next" | "ink" | "paper" | "done";

const slabClass: Record<SlabTone, { slab: string; pill: string }> = {
  next: {
    slab: "bg-accent text-[var(--on-accent)] active:bg-[var(--accent-press)]",
    pill: "bg-[var(--on-accent)] text-[var(--accent)]",
  },
  ink: {
    slab: "bg-[var(--ink)] text-[var(--surface)]",
    pill: "bg-[var(--surface)] text-[var(--ink)]",
  },
  paper: {
    slab: "bg-[var(--card)] text-[var(--ink)]",
    pill: "bg-[var(--ink)] text-[var(--surface)]",
  },
  done: {
    slab: "bg-[var(--backdrop)] text-[var(--muted)]",
    pill: "",
  },
};

function slabTones(cards: TaskCard[]): SlabTone[] {
  let undoneSeen = 0;
  return cards.map((card) => {
    if (card.done) return "done";
    undoneSeen += 1;
    if (undoneSeen === 1) return "next";
    return undoneSeen % 2 === 0 ? "ink" : "paper";
  });
}

// 판이 다음 판 아래로 접혀 들어가는 깊이. 가려지는 만큼 판 아래쪽에 여백을 더 둔다.
const tuck = 24;

export function Home({ state, onStart }: { state: StudyState; onStart: (task: Task) => void }) {
  const cards = taskCards(state);
  const tones = slabTones(cards);
  const doneCount = cards.filter((card) => card.done).length;
  const ratio = doneCount / cards.length;
  const streak = streakDays(state);

  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 pt-4 pb-6">
      <h1 className="text-[28px] font-bold tracking-[-0.02em]">오늘</h1>

      <section className="mt-5 flex items-center gap-5" aria-label="오늘 진행">
        <ProgressRing ratio={ratio} done={doneCount} total={cards.length} />
        <div>
          {/* 기록 화면과 같은 "N일 연속" 순서로 쓴다 */}
          <p className="text-[17px] font-medium text-[var(--muted)]">
            <span className="text-[28px] font-bold text-[var(--ink)] tabular-nums">{streak}</span>일 연속
          </p>
          {/* 진행 수는 원 안에 있으니, 옆에는 연속 일수가 어떻게 이어지는지만 적는다(학습 하나를 마치면 오늘이 더해짐) */}
          <p className="mt-1 text-[14px] text-[var(--muted)]">
            {studiedToday(state) ? "오늘도 이어졌어요" : "하나만 마쳐도 오늘이 이어져요"}
          </p>
        </div>
      </section>

      <ul className="mt-7 flex flex-col">
        {cards.map((card, index) => {
          const tone = tones[index];
          const isLast = index === cards.length - 1;
          return (
            <motion.li
              key={card.task}
              className="relative"
              style={{ zIndex: index, marginTop: index === 0 ? 0 : -tuck }}
              initial={{ y: 28, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ ...rise, delay: index * stagger }}
            >
              <button
                type="button"
                onClick={() => onStart(card.task)}
                disabled={card.done}
                className={`flex w-full flex-col justify-between rounded-[20px] px-6 pt-5 text-left shadow-[0_-10px_24px_-18px_rgb(0_0_0/0.45)] transition-[background-color,scale] duration-[120ms] ease-out active:scale-[0.985] ${slabClass[tone].slab}`}
                style={{ height: 150 + (isLast ? 0 : tuck), paddingBottom: 20 + (isLast ? 0 : tuck) }}
              >
                <span className="flex items-start justify-between gap-3">
                  <span>
                    {tone === "next" && <span className="block text-[13px] font-bold opacity-70">다음에 할 일</span>}
                    <span className="mt-0.5 block text-[26px] leading-tight font-bold tracking-[-0.02em]">{card.title}</span>
                  </span>
                  {!card.done && <Icon name="arrow" className="mt-1 size-6 shrink-0 opacity-80" />}
                </span>
                {card.done ? (
                  <span className="flex items-center gap-2 text-[15px] font-bold text-[var(--right)]">
                    <Icon name="check" className="size-5" />
                    마쳤어요
                  </span>
                ) : (
                  // r7의 검은 수량 알약. 판 색과 반대 색으로 칠해 어느 판에서도 읽힌다
                  <span className={`self-start rounded-full px-3 py-1 text-[15px] font-bold tabular-nums ${slabClass[tone].pill}`}>
                    {card.amount}
                    {card.unit}
                  </span>
                )}
              </button>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}

// 아무것도 마치지 않은 0일 때도 원이 보이도록 바탕 고리를 선 색으로 칠하고, 진행 수를 원 안에 둔다.
// 화면에 들어올 때 0에서부터 그려진다.
function ProgressRing({ ratio, done, total }: { ratio: number; done: number; total: number }) {
  const radius = 40;
  const length = 2 * Math.PI * radius;
  return (
    <div className="relative grid size-24 shrink-0 place-items-center" aria-hidden="true">
      <svg viewBox="0 0 96 96" className="absolute inset-0 size-full -rotate-90">
        <circle cx="48" cy="48" r={radius} fill="none" stroke="var(--line)" strokeWidth="8" />
        <motion.circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={length}
          initial={{ strokeDashoffset: length }}
          animate={{ strokeDashoffset: length * (1 - ratio) }}
          transition={draw}
          opacity={ratio === 0 ? 0 : 1}
        />
      </svg>
      <p className="text-[24px] font-bold tabular-nums">
        {done}
        <span className="text-[17px] text-[var(--muted)]">/{total}</span>
      </p>
    </div>
  );
}

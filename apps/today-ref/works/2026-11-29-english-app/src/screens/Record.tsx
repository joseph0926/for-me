import { motion } from "motion/react";

import { studiedDays, today } from "../data";
import { draw, rise, stagger, sweep } from "../motion";
import { graduatedStage } from "../schedule";
import { streakDays, studiedToday, totalStudiedDays, weekActivity, type StudyState } from "../study";

const weekdayNames = ["일", "월", "화", "수", "목", "금", "토"];

// 하루 학습 목표(주제 brief의 "하루 30분 안쪽")와 일주일 목표, 가장 긴 막대의 높이
const goalMinutes = 30;
const weekGoalMinutes = goalMinutes * 7;
const chartHeight = 112;

// 단어 기억 단계는 상태색(초록, 빨강)이나 강조색(노랑)이 아니라 먹색 농도로 나눈다
const memoryColors = {
  learning: "var(--line)",
  lasting: "var(--muted)",
  graduated: "var(--ink)",
};

// 막대 색. 목표를 채운 날은 진하게, 못 채운 날은 옅게 두어 한눈에 나뉘게 하고, 오늘은 먹색이다.
function barColor(minutes: number, isToday: boolean): string {
  if (isToday) return "var(--ink)";
  return minutes >= goalMinutes
    ? "color-mix(in srgb, var(--ink) 42%, transparent)"
    : "color-mix(in srgb, var(--ink) 14%, transparent)";
}

export function Record({ state }: { state: StudyState }) {
  const week = weekActivity(state);
  const maxMinutes = Math.max(...week.map((day) => day.minutes), goalMinutes);
  const totals = {
    reviewed: week.reduce((sum, day) => sum + day.reviewed, 0),
    passages: week.reduce((sum, day) => sum + day.passages, 0),
    minutes: week.reduce((sum, day) => sum + day.minutes, 0),
  };
  const goalDays = week.filter((day) => day.minutes >= goalMinutes).length;
  // 진행은 실제 복습 결과로만 센다. 1주 간격을 넘겨 맞힌 단어와 30일 간격까지 맞혀 졸업한 단어다.
  const learning = state.words.filter((word) => word.stage > 0 && word.stage < 4).length;
  const lasting = state.words.filter((word) => word.stage >= 4 && word.stage < graduatedStage).length;
  const graduated = state.words.filter((word) => word.stage >= graduatedStage).length;
  const wordTotal = learning + lasting + graduated;

  return (
    <div className="h-full overflow-y-auto px-5 pt-4 pb-8">
      <h1 className="text-[28px] font-bold tracking-[-0.02em]">기록</h1>

      {/* r4 통계 화면처럼 맨 위에 목표 원 하나로 이번 주가 어땠는지 먼저 보여 준다 */}
      <section className="mt-5 flex items-center gap-5" aria-label="이번 주 목표">
        <GoalRing ratio={Math.min(totals.minutes / weekGoalMinutes, 1)} />
        <div>
          <p className="text-[14px] text-[var(--muted)]">이번 주 공부한 시간</p>
          <p className="mt-0.5 text-[17px] font-medium text-[var(--muted)]">
            <span className="text-[36px] leading-none font-bold tracking-[-0.02em] text-[var(--ink)] tabular-nums">
              {totals.minutes}
            </span>
            분
          </p>
          <p className="mt-1.5 text-[14px] text-[var(--muted)]">
            목표 {weekGoalMinutes}분 중 <span className="font-bold text-[var(--ink)] tabular-nums">{Math.round((totals.minutes / weekGoalMinutes) * 100)}%</span>
          </p>
        </div>
      </section>

      {/* 핵심 숫자 셋은 상자 없이 세로 선으로만 나눈다(r6 전체 진행의 큰 숫자) */}
      <dl className="mt-8 grid grid-cols-3 divide-x divide-[var(--line)]">
        <Stat index={0} label="연속" value={streakDays(state)} unit="일" />
        <Stat index={1} label="복습한 단어" value={totals.reviewed} unit="개" />
        <Stat index={2} label="읽은 지문" value={totals.passages} unit="개" />
      </dl>

      <section className="mt-10" aria-label="하루 공부한 시간">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[19px] font-bold tracking-[-0.01em]">하루 공부한 시간</h2>
          <p className="text-[13px] text-[var(--muted)]">
            목표 {goalMinutes}분을 채운 날 <span className="font-bold text-[var(--ink)] tabular-nums">{goalDays}</span>일
          </p>
        </div>
        <div className="relative mt-5 flex items-end gap-2.5" style={{ height: `${chartHeight}px` }} aria-hidden="true">
          <div
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--muted)] opacity-60"
            style={{ bottom: `${(goalMinutes / maxMinutes) * chartHeight}px` }}
          />
          {week.map((day, index) => (
            <motion.div
              key={day.date}
              className="flex-1 origin-bottom rounded-t-[6px]"
              style={{
                height: `${Math.max((day.minutes / maxMinutes) * chartHeight, 4)}px`,
                background: barColor(day.minutes, day.date === today),
              }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ ...draw, delay: 0.1 + index * 0.04 }}
            />
          ))}
        </div>
        {/* 분 숫자는 목표선과 겹치지 않게 막대 위가 아니라 요일 아래에 둔다 */}
        <div className="mt-2 flex gap-2.5" aria-hidden="true">
          {week.map((day) => {
            const isToday = day.date === today;
            return (
              <span key={day.date} className="flex flex-1 flex-col items-center">
                <span className={`text-[12px] ${isToday ? "font-bold text-[var(--ink)]" : "text-[var(--muted)]"}`}>
                  {isToday ? "오늘" : weekdayNames[new Date(`${day.date}T00:00:00Z`).getUTCDay()]}
                </span>
                <span className={`text-[12px] tabular-nums ${isToday ? "font-bold text-[var(--ink)]" : "text-[var(--muted)]"}`}>
                  {day.minutes}분
                </span>
              </span>
            );
          })}
        </div>
      </section>

      <section className="mt-10" aria-label="단어 기억">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[19px] font-bold tracking-[-0.01em]">단어 기억</h2>
          <p className="text-[13px] text-[var(--muted)]">
            모두 <span className="font-bold text-[var(--ink)] tabular-nums">{wordTotal}</span>개
          </p>
        </div>
        <div className="mt-4 flex h-3 gap-[3px] overflow-hidden rounded-full" aria-hidden="true">
          {(
            [
              ["learning", learning],
              ["lasting", lasting],
              ["graduated", graduated],
            ] as const
          ).map(([key, count], index) => (
            <motion.div
              key={key}
              className="h-full origin-left"
              style={{ width: `${(count / wordTotal) * 100}%`, background: memoryColors[key] }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ ...draw, delay: 0.2 + index * 0.08 }}
            />
          ))}
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          <MemoryStat label="익히는 중" value={learning} color={memoryColors.learning} />
          <MemoryStat label="1주 넘게 기억" value={lasting} color={memoryColors.lasting} />
          <MemoryStat label="졸업" value={graduated} color={memoryColors.graduated} />
        </dl>
      </section>

      <section className="mt-10" aria-label="공부한 날">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[19px] font-bold tracking-[-0.01em]">11월</h2>
          <p className="text-[13px] text-[var(--muted)]">
            지금까지 공부한 날 <span className="font-bold text-[var(--ink)] tabular-nums">{totalStudiedDays(state)}</span>일
          </p>
        </div>
        <MonthCalendar done={studiedToday(state)} />
      </section>
    </div>
  );
}

function GoalRing({ ratio }: { ratio: number }) {
  const radius = 44;
  const length = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 104 104" className="size-[104px] shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="52" cy="52" r={radius} fill="none" stroke="var(--line)" strokeWidth="10" />
      <motion.circle
        cx="52"
        cy="52"
        r={radius}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={length}
        initial={{ strokeDashoffset: length }}
        animate={{ strokeDashoffset: length * (1 - ratio) }}
        transition={draw}
      />
    </svg>
  );
}

function Stat({ index, label, value, unit }: { index: number; label: string; value: number; unit: string }) {
  return (
    <motion.div
      className="px-3 first:pl-0"
      initial={{ y: 10, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ ...rise, delay: 0.1 + index * stagger }}
    >
      <dt className="text-[13px] text-[var(--muted)]">{label}</dt>
      <dd className="mt-1 text-[15px] font-medium text-[var(--muted)]">
        <span className="text-[28px] leading-none font-bold tracking-[-0.02em] text-[var(--ink)] tabular-nums">{value}</span>
        {unit}
      </dd>
    </motion.div>
  );
}

// r6의 연속 달력처럼 이어서 공부한 날을 형광펜 한 줄로 잇는다. 한 주 줄 안에서 앞뒤 날도 공부했으면
// 그쪽 끝을 둥글리지 않아 띠가 이어지고, 띠는 줄마다 왼쪽에서 오른쪽으로 그어진다.
function MonthCalendar({ done }: { done: boolean }) {
  const studied = new Set(done ? [...studiedDays, today] : studiedDays);
  const blanks = new Date("2026-11-01T00:00:00Z").getUTCDay();
  const days = Array.from({ length: 30 }, (_, index) => `2026-11-${String(index + 1).padStart(2, "0")}`);
  const cells: (string | null)[] = [...Array.from({ length: blanks }, () => null), ...days];

  return (
    <div className="mt-4">
      <div className="grid grid-cols-7 text-center text-[12px] text-[var(--muted)]">
        {weekdayNames.map((name) => (
          <span key={name} className="pb-2">
            {name}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1.5 text-center">
        {cells.map((date, position) => {
          if (!date) return <span key={`blank-${position}`} />;
          const column = position % 7;
          const row = Math.floor(position / 7);
          const isToday = date === today;
          const isStudied = studied.has(date);
          const previous = cells[position - 1];
          const next = cells[position + 1];
          const joinsPrevious = column > 0 && previous !== null && previous !== undefined && studied.has(previous);
          const joinsNext = column < 6 && next !== null && next !== undefined && studied.has(next);
          return (
            <span
              key={date}
              className="relative grid h-9 place-items-center"
              aria-label={`11월 ${Number(date.slice(8))}일${isToday ? " 오늘" : ""}${isStudied ? " 공부함" : ""}`}
            >
              {isStudied && (
                <motion.span
                  aria-hidden="true"
                  className={`absolute inset-y-[3px] origin-left bg-[var(--mark)] ${joinsPrevious ? "left-0" : "left-[3px] rounded-l-full"} ${
                    joinsNext ? "right-0" : "right-[3px] rounded-r-full"
                  }`}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ ...sweep, delay: 0.25 + row * 0.09 + column * 0.03 }}
                />
              )}
              <span
                className={`relative grid size-8 place-items-center rounded-full text-[13px] tabular-nums ${
                  isStudied ? "font-bold text-[var(--ink)]" : "text-[var(--muted)]"
                } ${isToday ? "shadow-[0_0_0_2px_var(--ink)]" : ""}`}
              >
                {Number(date.slice(8))}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function MemoryStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[13px] text-[var(--muted)]">
        <span className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} aria-hidden="true" />
        {label}
      </dt>
      <dd className="text-[22px] font-bold tabular-nums">{value}</dd>
    </div>
  );
}

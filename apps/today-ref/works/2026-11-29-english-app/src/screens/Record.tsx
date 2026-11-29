import { studiedDays, today } from "../data";
import { graduatedStage } from "../schedule";
import { streakDays, studiedToday, totalStudiedDays, weekActivity, type StudyState } from "../study";

const weekdayNames = ["일", "월", "화", "수", "목", "금", "토"];

export function Record({ state }: { state: StudyState }) {
  const week = weekActivity(state);
  const maxMinutes = Math.max(...week.map((day) => day.minutes), 30);
  const totals = {
    reviewed: week.reduce((sum, day) => sum + day.reviewed, 0),
    passages: week.reduce((sum, day) => sum + day.passages, 0),
    minutes: week.reduce((sum, day) => sum + day.minutes, 0),
  };
  // 진행은 실제 복습 결과로만 센다. 1주 간격을 넘겨 맞힌 단어와 30일 간격까지 맞혀 졸업한 단어다.
  const learning = state.words.filter((word) => word.stage > 0 && word.stage < 4).length;
  const lasting = state.words.filter((word) => word.stage >= 4 && word.stage < graduatedStage).length;
  const graduated = state.words.filter((word) => word.stage >= graduatedStage).length;
  const wordTotal = learning + lasting + graduated;

  return (
    <div className="h-full overflow-y-auto px-5 pt-4 pb-6">
      <h1 className="text-[28px] font-bold tracking-[-0.02em]">기록</h1>

      {/* r4처럼 7일 활동을 위에, 연속 일수와 달력을 맨 아래에 둔다 */}
      <section className="mt-5" aria-label="7일 활동">
        <h2 className="text-[17px] font-bold">7일 활동</h2>
        <div className="mt-4 flex h-20 items-end gap-2" aria-hidden="true">
          {week.map((day) => (
            <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
              <div
                className={`w-full rounded-[2px] ${day.date === today ? "bg-accent" : "bg-[var(--line)]"}`}
                style={{ height: `${Math.max((day.minutes / maxMinutes) * 64, 3)}px` }}
              />
              <span className="text-[12px] text-[var(--muted)]">{weekdayNames[new Date(`${day.date}T00:00:00Z`).getUTCDay()]}</span>
            </div>
          ))}
        </div>
        <dl className="mt-3 divide-y divide-[var(--line)]">
          <ActivityRow label="복습한 단어" value={`${totals.reviewed}개`} />
          <ActivityRow label="읽은 지문" value={`${totals.passages}개`} />
          <ActivityRow label="공부한 시간" value={`${totals.minutes}분`} />
        </dl>
      </section>

      <section className="mt-7" aria-label="단어 기억">
        <h2 className="text-[17px] font-bold">단어 기억</h2>
        <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-[var(--backdrop)]" aria-hidden="true">
          <div className="bg-[var(--line)]" style={{ width: `${(learning / wordTotal) * 100}%` }} />
          <div className="bg-[var(--accent)]" style={{ width: `${(lasting / wordTotal) * 100}%` }} />
          <div className="bg-[var(--right)]" style={{ width: `${(graduated / wordTotal) * 100}%` }} />
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2">
          <MemoryStat label="익히는 중" value={learning} />
          <MemoryStat label="1주 넘게 기억" value={lasting} />
          <MemoryStat label="졸업" value={graduated} />
        </dl>
      </section>

      <section className="mt-7" aria-label="연속 학습">
        <div className="flex items-end justify-between">
          <p className="text-[15px] text-[var(--muted)]">
            <span className="text-[40px] leading-none font-bold text-[var(--ink)] tabular-nums">{streakDays(state)}</span>일 연속
          </p>
          <p className="text-[14px] text-[var(--muted)]">
            공부한 날 <span className="font-bold text-[var(--ink)] tabular-nums">{totalStudiedDays(state)}</span>일
          </p>
        </div>
        <MonthCalendar done={studiedToday(state)} />
      </section>
    </div>
  );
}

function MonthCalendar({ done }: { done: boolean }) {
  const studied = new Set(done ? [...studiedDays, today] : studiedDays);
  const first = new Date("2026-11-01T00:00:00Z");
  const blanks = first.getUTCDay();
  const days = Array.from({ length: 30 }, (_, index) => `2026-11-${String(index + 1).padStart(2, "0")}`);
  return (
    <div className="mt-5">
      <p className="text-[14px] font-medium">11월</p>
      <div className="mt-2 grid grid-cols-7 gap-y-1.5 text-center text-[12px] text-[var(--muted)]">
        {weekdayNames.map((name) => (
          <span key={name}>{name}</span>
        ))}
        {Array.from({ length: blanks }, (_, index) => (
          <span key={`blank-${index}`} />
        ))}
        {days.map((date) => {
          const isToday = date === today;
          const isStudied = studied.has(date);
          return (
            <span key={date} className="grid place-items-center">
              <span
                className={`relative grid size-8 place-items-center rounded-full text-[13px] tabular-nums ${
                  isStudied ? "bg-[var(--mark)] font-bold text-[var(--ink)]" : ""
                }`}
                aria-label={`11월 ${Number(date.slice(8))}일${isToday ? " 오늘" : ""}${isStudied ? " 공부함" : ""}`}
              >
                {Number(date.slice(8))}
                {isToday && <span className="absolute -bottom-1.5 size-1 rounded-full bg-[var(--ink)]" aria-hidden="true" />}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function ActivityRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-3">
      <dt className="text-[15px] text-[var(--muted)]">{label}</dt>
      <dd className="text-[16px] font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function MemoryStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-[13px] text-[var(--muted)]">{label}</dt>
      <dd className="text-[22px] font-bold tabular-nums">{value}</dd>
    </div>
  );
}

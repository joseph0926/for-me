// 단어 복습 일정. 간격은 1, 3, 7, 14, 30일이고, 30일 간격에서 맞히면 졸업한다.
// 판정은 네 단계로 남긴다. 나중에 단어마다 간격을 따로 계산하는 방식(FSRS)으로 옮길 때 Again, Hard, Good, Easy로 대응한다.
// 근거: my-wiki concepts/spaced-repetition-scheduling.md, concepts/english-reading-coverage-and-word-practice.md

export const intervalDays = [1, 3, 7, 14, 30] as const;

// 실패: 틀림. 힌트: 힌트를 본 뒤 맞힘. 성공: 힌트 없이 맞힘. 즉답: 힌트 없이 빨리 맞힘.
export type Grade = "fail" | "hinted" | "pass" | "instant";

// 단계 0은 아직 첫 복습 전이고, 1~5는 intervalDays의 몇 번째 간격에 있는지다. 6은 졸업.
export const graduatedStage = intervalDays.length + 1;

// 즉답으로 보는 시간. 선택지를 연 뒤 이 시간 안에 맞히면 즉답이다. 판정 기록에만 쓰고 간격은 성공과 같다.
export const instantMs = 4000;

export function nextStage(stage: number, grade: Grade): number {
  if (grade === "fail") return 1;
  if (grade === "hinted") return Math.max(stage, 1);
  return Math.min(stage + 1, graduatedStage);
}

export function daysUntilNext(stage: number): number | null {
  if (stage >= graduatedStage) return null;
  return intervalDays[Math.max(stage, 1) - 1];
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function nextReviewLabel(stage: number): string {
  const days = daysUntilNext(stage);
  if (days === null) return "졸업";
  if (days === 1) return "내일 복습";
  if (days === 7) return "1주 뒤 복습";
  if (days === 14) return "2주 뒤 복습";
  if (days === 30) return "한 달 뒤 복습";
  return `${days}일 뒤 복습`;
}

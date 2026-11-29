// identity.motion: 킥오프 휘슬처럼 짧고 단단하게. 흐림 등장은 쓰지 않는다.
export const ease = [0.2, 0.9, 0.3, 1] as const;

export const duration = {
  quick: 0.16,
  base: 0.22,
  slow: 0.26,
} as const;

// 구매 확인 창은 0.96배에서 커지며 나타나고 같은 길로 사라진다(tastepin 게임 상점 모달 값).
// 2026-11-29 사용자 피드백("modal 애니메이션 없음")으로, 배율만으로는 움직임이 느껴지지 않아 아래 20px에서 떠오르게 하고 260ms로 늘렸다.
export const pop = {
  initial: { opacity: 0, y: 20, scale: 0.96 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.26, ease } },
  exit: { opacity: 0, y: 12, scale: 0.98, transition: { duration: 0.16, ease } },
} as const;

// 같은 창 안에서 확인과 충전을 오갈 때 내용이 옆으로 짧게 밀리며 바뀐다.
export const swap = {
  initial: { opacity: 0, x: 16 },
  animate: { opacity: 1, x: 0, transition: { duration: 0.2, ease } },
  exit: { opacity: 0, x: -16, transition: { duration: 0.12, ease } },
} as const;

export const fade = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: duration.base, ease },
} as const;

// 팩 개봉(tastepin 게임 상점 팩 개봉 값). 카드는 낮은 등급부터 0.45초 간격으로 뒤집히고,
// 가장 높은 카드는 0.7초 더 멈췄다 뒤집힌다. 첫 카드는 부채꼴이 한 줄로 서는 380ms 뒤에 시작한다.
export const fanSettle = 0.38;

// 열기를 누르면 포장이 0.22초 떨린 뒤, 윗단이 위로 찢겨 날아가고 몸통이 아래로 60px 내려가며 0.32초에 사라진다
// (tastepin 팩 개봉 값). 카드는 그다음 부채꼴로 올라온다.
export const tear = { shake: 0.22, out: 0.32 } as const;

export function revealSchedule(count: number): number[] {
  const gap = 0.45;
  const lastPause = 0.7;
  return Array.from({ length: count }, (_, index) => fanSettle + 0.2 + index * gap + (index === count - 1 ? lastPause : 0));
}

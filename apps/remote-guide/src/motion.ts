// identity.motion의 값. 모든 UI 전환은 감속 곡선이고 300ms를 넘지 않는다.
export const easeOut = [0.2, 0.8, 0.2, 1] as const;

export const duration = {
  // 단계 펼침과 접힘의 높이
  expand: 0.22,
  // 펼친 내용이 나타남(tastepin 펼침 영역: 이동 없이 opacity만)
  reveal: 0.16,
  // 도구 탭과 컴퓨터 고르기의 고른 표시 이동
  select: 0.2,
  // 번호 원이 체크로 바뀜
  check: 0.16,
  // 진행 막대 길이
  progress: 0.3,
  // 복사 버튼의 글자 바뀜
  copy: 0.14,
  // 건너뜀, 미검증 이름표 나타남
  tag: 0.12,
} as const;

// 복사됨 표시가 원래대로 돌아가기까지(ms)
export const copyResetMs = 1600;

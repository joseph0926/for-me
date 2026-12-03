// identity.motion의 값. 편지를 한 장 더 펼치듯 감속 곡선 하나로 짧게 움직이고, 흐림과 튕김은 쓰지 않는다.
// 모션 줄이기 설정은 main.tsx의 MotionConfig(reducedMotion="user")가 따른다.
const ease = [0.23, 1, 0.32, 1] as const;

// 짧게와 길게를 바꿀 때 소개 칸의 높이
export const heightChange = { duration: 0.24, ease };
// 소개 글이 바뀔 때
export const textChange = { duration: 0.16, ease };
// 고른 쪽 밑줄이 옮겨 갈 때
export const underlineMove = { duration: 0.2, ease };
// 소식지 입력 줄이 열리고 닫힐 때
export const rowOpen = { duration: 0.2, ease };

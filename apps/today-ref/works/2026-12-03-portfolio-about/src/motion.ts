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

// 사용자 피드백(2026-12-03 "너무 밋밋합니다, 3d나 임팩트가 없습니다") 뒤에 더한 값.
// 첫 화면 등장은 한 번뿐인 장면이라 300ms 바닥을 넘겨 450ms로 둔다(topic.json identity.basis에 이유).
export const heroLine = { duration: 0.45, ease };
export const heroStagger = 0.09;
// 명함: 스프링은 명함처럼 손에 쥔 작은 물체에만 쓴다(tastepin 모션 기본값 visualDuration 0.25, bounce 0.15)
export const cardTilt = { stiffness: 220, damping: 22, mass: 0.6 };
export const cardFlip = { type: "spring", visualDuration: 0.5, bounce: 0.15 } as const;
export const cardEnter = { type: "spring", visualDuration: 0.7, bounce: 0.15, delay: 0.35 } as const;
// 스크롤로 들어오는 글: 24px 아래에서 제자리로(tastepin 이동 거리 24px). opacity는 건드리지 않아 애니메이션 없이도 보인다
export const reveal = { duration: 0.3, ease };

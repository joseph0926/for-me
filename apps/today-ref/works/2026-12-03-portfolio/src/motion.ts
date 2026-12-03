// identity.motion의 값. 모션 줄이기 설정은 main.tsx의 MotionConfig(reducedMotion="user")와
// 각 컴포넌트의 useReducedMotion()이 함께 따른다(스크롤 연동과 커서 추적은 MotionConfig가 끄지 못한다).

// UI 반응: 300ms 이하 감속 곡선
const uiEase = [0.23, 1, 0.32, 1] as const;
export const rowFade = { duration: 0.2, ease: uiEase };
export const previewToggle = { duration: 0.2, ease: uiEase };
export const pageEnter = { duration: 0.24, ease: uiEase };

// 연출층. 첫 화면 장면은 한 번만 재생하는 등장이라 300ms 바닥을 넘긴다(topic.json identity.basis).
const sceneEase = [0.16, 1, 0.3, 1] as const;
export const plateEnter = (order: number) => ({ duration: 0.9, ease: sceneEase, delay: 0.15 + order * 0.11 });
export const nameRise = { duration: 0.6, ease: sceneEase, delay: 0.25 };

// 보조 연출 두 가지의 스프링
export const sceneTilt = { stiffness: 120, damping: 20 };
export const previewFollow = { stiffness: 300, damping: 30 };

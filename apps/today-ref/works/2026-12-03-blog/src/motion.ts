import type { Transition } from "motion/react";

// identity.motion의 값. 모든 UI 전환은 300ms 이하의 감속 곡선이고 ease-in과 흐림은 쓰지 않는다.
export const settle = [0.23, 1, 0.32, 1] as const;

// 화면이 바뀔 때 새 화면이 6px 아래에서 올라오며 진해진다
export const page: Transition = { duration: 0.2, ease: settle };
export const pageFrom = { opacity: 0, y: 6 };

// 주제 밑줄, 교정 단계 밑줄처럼 고른 것을 가리키는 표시가 옮겨 가는 길이.
// 반복해서 누르는 목록 갱신은 목록을 움직이지 않고 바로 바꾸고, 바뀐 표시는 누른 쪽에 둔다.
export const indicator: Transition = { duration: 0.2, ease: settle };

// 목차의 지금 소제목 표시가 다음 줄로 옮겨 가는 길이
export const marker: Transition = { duration: 0.16, ease: settle };

// 좋아요 수가 세로로 넘어가는 길이. 새 숫자가 10px 아래에서 올라오고 이전 숫자와 겹쳐 지나간다.
export const roll: Transition = { duration: 0.2, ease: [0.22, 1, 0.36, 1] };

// 하트를 채우고 비울 때 두 아이콘이 0.5배에서 겹쳐 바뀐다
export const iconSwap: Transition = {
  duration: 0.2,
  ease: [0.215, 0.61, 0.355, 1],
};

// 펼침 영역: 높이는 220ms로 아래를 밀고, 내용은 이동 없이 160ms로 진해진다
export const unfold: Transition = { duration: 0.22, ease: settle };
export const unfoldContent: Transition = { duration: 0.16, ease: settle };

// 알림: 가장자리 16px에서 300ms로 들어오고 같은 길로 나간다
export const toast: Transition = { duration: 0.3, ease: [0.25, 0.1, 0.25, 1] };

// 구독 완료와 오류 문구 같은 작은 등장
export const small: Transition = { duration: 0.18, ease: settle };

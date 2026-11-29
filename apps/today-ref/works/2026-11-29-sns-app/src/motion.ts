import type { Transition } from "motion/react";

// identity.motion의 값. 격자 사진이 상세로 이어져 커지는 공유 요소만 스프링이고, 가장자리에서 들어오는 면은 곡선이다.
export const easeOutCubic = [0.215, 0.61, 0.355, 1] as const;
export const easeOutQuint = [0.22, 1, 0.36, 1] as const;

export const hero: Transition = { type: "spring", visualDuration: 0.32, bounce: 0 };
export const small: Transition = { type: "spring", visualDuration: 0.25, bounce: 0.15 };
export const enter: Transition = { duration: 0.22, ease: easeOutCubic };
export const sheet: Transition = { duration: 0.3, ease: easeOutCubic };
export const page: Transition = { duration: 0.24, ease: easeOutCubic };
export const roll: Transition = { duration: 0.2, ease: easeOutQuint };

// 격자가 처음 들어올 때 열마다 늦추는 간격(초)
export const columnStagger = 0.04;
export const press = { scale: 0.95 };

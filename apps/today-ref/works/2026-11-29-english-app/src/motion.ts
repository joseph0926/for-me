// 모션 값(topic.json identity.motion). 채점처럼 짧고 분명하게 움직이고, 튕김과 흐림 등장은 쓰지 않는다.
export const settle = [0.2, 0.9, 0.3, 1] as const;

// 정답과 오답 띠가 아래에서 올라오는 움직임
export const band = { duration: 0.22, ease: settle };
// 다음 문제로 넘어갈 때 이전 문제가 왼쪽으로 밀려나는 움직임
export const slide = { duration: 0.18, ease: settle };
// 단어 시트는 tastepin 드로어 값(곡선 300ms, 스프링 없이)을 따른다
export const sheet = { duration: 0.3, ease: settle };
// 단어장에 넣은 단어의 형광 칠이 왼쪽에서 오른쪽으로 번지는 길이
export const highlight = { duration: 0.12, ease: "linear" } as const;

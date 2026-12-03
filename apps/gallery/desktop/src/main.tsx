import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "lastframe/react";

import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root가 없습니다");

// 측정용 빌드(VITE_LASTFRAME_MARK=1)에서만 저장 화면 왼쪽 위에 색 점을 그린다. lastframe은 이 스타일을 저장 화면과 함께
// 담고 [data-lastframe-frame]은 저장 화면에만 있어서, 녹화에서 점이 사라진 순간이 실제 화면으로 넘어간 시각이다.
// 목록이 반영되면 점이 청록으로 바뀐다(useVisibleThumbsReady의 markStage).
// 측정 방법은 ../docs/mac-verification.md의 "lastframe 적용 후 측정 지표와 판단 기준"에 있다.
if (import.meta.env.VITE_LASTFRAME_MARK === "1") {
  const mark = document.createElement("style");
  mark.textContent =
    "[data-lastframe-frame]::after{content:'';position:fixed;left:0;top:0;width:24px;height:24px;background:#ff00ff;z-index:2147483647}" +
    "[data-lastframe-frame][data-stage='loaded']::after{background:#00ffff}";
  document.head.append(mark);
}

// 첫 렌더는 "폴더를 읽는 중" 화면이므로, 보관함 썸네일이 그려질 때까지 저장 화면을 둔다(App의 useFrameReady).
// 교차 전환은 끈다. 2026-12-02 실험 중이며 결과는 ../docs/mac-verification.md에 있다.
createRoot(root, { waitForReady: true, transition: false }).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);

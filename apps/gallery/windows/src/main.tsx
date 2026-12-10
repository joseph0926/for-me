import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "lastframe/react";

import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root가 없습니다");

createRoot(root, { waitForReady: true, transition: false }).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { lastframe } from "lastframe/vite";
import { defineConfig, loadEnv } from "vite";

import packageJson from "./package.json";

export default defineConfig(({ mode }) => {
  // 측정용 빌드(VITE_LASTFRAME_EXCLUDE_IMAGES=1)에서만 저장 화면에서 이미지도 뺀다. 저장 화면의 원본 해독이 조작 가능
  // 시각을 늦추는지 가르는 실험이다(../docs/mac-verification.md). mask는 반복 애니메이션 블록을 남겨 쓰지 않는다.
  const excludeImages = loadEnv(mode, ".", "VITE_").VITE_LASTFRAME_EXCLUDE_IMAGES === "1";

  return {
    plugins: [
      react(),
      tailwindcss(),
      lastframe({
        routes: ["/"],
        // 앱 버전이 바뀌면 지난 버전에서 저장한 화면을 쓰지 않는다. 배치가 바뀐 화면이 잠깐 비치는 것을 막는다.
        version: packageJson.version,
        // 알림, 사진 보기와 비교 같은 대화상자, 메뉴는 다시 켤 때 열려 있지 않으므로 저장 화면에서 뺀다.
        exclude: ['[aria-live="polite"]', '[role="dialog"]', '[role="menu"]', ...(excludeImages ? ["img"] : [])],
      }),
    ],
  };
});

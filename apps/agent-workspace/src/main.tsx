import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

async function start() {
  // 앱 밖 브라우저에서 개발 서버를 열면 Tauri 연결이 없다. 그때만 가짜 연결을 넣어 화면을 볼 수 있게 한다.
  if (import.meta.env.DEV && !window.__TAURI__) {
    const { installPreviewBackend } = await import("./preview.ts");
    installPreviewBackend(new URLSearchParams(window.location.search).get("fixture"));
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();

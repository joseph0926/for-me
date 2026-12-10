import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { lastframe } from "lastframe/vite";
import { defineConfig } from "vite";
import { version } from "./package.json";

// Tauri 개발 창이 이 주소(tauri.conf.json의 devUrl)를 연다.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    lastframe({
      routes: ["/"],
      version,
      exclude: ['[role="dialog"]', '[role="menu"]', '[aria-live="polite"]'],
    }),
  ],
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
});

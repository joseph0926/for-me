import { cached, saveCached, type VideoInfo } from "./mediaCache";

// 목록과 필름 띠가 같은 영상을 요청해도 한 번만 읽는다. 실제 재생기는 이 대기열을 쓰지 않는다.
const pending = new Map<string, Set<(url: string | null) => void>>();
const running = new Set<string>();
const recent = new Map<string, string>();
const listeners = new Set<(src: string, info: VideoInfo) => void>();

export function watchVideoInfo(listener: (src: string, info: VideoInfo) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function readFrame(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let callback: number | undefined;
    const finish = (url: string | null) => {
      clearTimeout(timer);
      if (callback !== undefined) video.cancelVideoFrameCallback(callback);
      video.onseeked = video.onerror = video.onloadedmetadata = null;
      video.removeAttribute("src");
      video.load();
      resolve(url);
    };
    const timer = setTimeout(() => finish(null), 6000);
    video.onloadedmetadata = () => {
      const info = { width: video.videoWidth, height: video.videoHeight, duration: Number.isFinite(video.duration) ? video.duration : 0 };
      if (!info.width || !info.height) return;
      void saveCached("videos", src, info);
      for (const notify of listeners) notify(src, info);
      video.currentTime = info.duration > 0 ? Math.min(0.1, info.duration / 2) : 0.1;
    };
    const capture = () => {
      try {
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 384 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
        canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return finish(null);
        const frame = new VideoFrame(video);
        try {
          context.drawImage(frame, 0, 0, canvas.width, canvas.height);
        } finally {
          frame.close();
        }
        finish(canvas.toDataURL("image/jpeg", 0.82));
      } catch { finish(null); }
    };
    video.onseeked = () => {
      if (!video.requestVideoFrameCallback || typeof VideoFrame === "undefined") return finish(null);
      // 위치 이동 직후 복사하면 WebKit이 한 장마다 약 1초 멈춰, 그릴 수 있는 장면이 도착할 때만 복사한다.
      callback = video.requestVideoFrameCallback(capture);
      void video.play().catch(() => finish(null));
    };
    video.onerror = () => finish(null);
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = src;
  });
}

async function load(src: string) {
  let url = await cached("covers", src);
  if (!url && pending.has(src)) {
    url = await readFrame(src) ?? undefined;
    if (url) void saveCached("covers", src, url);
  }
  if (url) {
    recent.set(src, url);
    if (recent.size > 128) recent.delete(recent.keys().next().value!);
  }
  const callbacks = pending.get(src);
  pending.delete(src);
  running.delete(src);
  callbacks?.forEach((show) => show(url ?? null));
  advance();
}

function advance() {
  for (const src of pending.keys()) {
    if (running.size >= 2) break;
    if (running.has(src)) continue;
    running.add(src);
    void load(src);
  }
}

export function requestCover(src: string, show: (url: string | null) => void) {
  const url = recent.get(src);
  if (url) {
    show(url);
    return;
  }
  const callbacks = pending.get(src) ?? new Set();
  callbacks.add(show);
  pending.set(src, callbacks);
  advance();
  return () => {
    callbacks.delete(show);
    if (!callbacks.size) pending.delete(src);
  };
}

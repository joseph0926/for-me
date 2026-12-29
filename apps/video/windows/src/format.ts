export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

export function dayName(ms: number, now = new Date()): string {
  const date = new Date(ms);
  const midnight = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  // 서머타임이 있는 곳에서도 하루 차이로 세도록 반올림한다.
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  if (days === 0) return "오늘";
  if (days === 1) return "어제";
  const year = date.getFullYear() === now.getFullYear() ? "" : `${date.getFullYear()}년 `;
  return `${year}${date.getMonth() + 1}월 ${date.getDate()}일`;
}

export function fileSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

// 1.0, 0.75처럼 소수 한 자리는 늘 보인다.
export const rateName = (rate: number) => (Number.isInteger(rate) ? rate.toFixed(1) : String(rate));

const codecNames: Record<string, string> = {
  h264: "H.264", hevc: "HEVC", av1: "AV1", vp9: "VP9", vp8: "VP8", mpeg2video: "MPEG-2", mpeg4: "MPEG-4", vc1: "VC-1",
  wmv3: "WMV 9", prores: "ProRes", aac: "AAC", mp3: "MP3", ac3: "AC-3", eac3: "E-AC-3", dts: "DTS", truehd: "TrueHD", flac: "FLAC",
  opus: "Opus", vorbis: "Vorbis",
};
export const codecName = (codec: string) => codecNames[codec] ?? codec.toUpperCase();

export const channelName = (channels: number) =>
  ({ 1: "모노", 2: "스테레오", 6: "5.1채널", 8: "7.1채널" })[channels] ?? `${channels}채널`;

export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("\\")));
export const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// 본 비율. 길이를 모르면 0이다.
export const watched = (video: { positionMs: number; durationMs: number }) =>
  video.durationMs > 0 ? Math.min(1, video.positionMs / video.durationMs) : 0;

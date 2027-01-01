// Rust와 주고받는 값과 명령. 이름은 src-tauri/src/lib.rs, player.rs와 맞춘다.
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

export interface FileInfo {
  bytes: number;
  modifiedMs: number;
}

export interface Video {
  path: string;
  title: string;
  // 파일이 없으면 null이다. 이때는 기록만 지울 수 있다.
  file: FileInfo | null;
  positionMs: number;
  durationMs: number;
  playedAtMs: number | null;
}

export type FolderSort = "added" | "name";

export interface Folder {
  path: string;
  name: string;
  available: boolean;
}

export interface Home {
  folders: Folder[];
  sort: FolderSort;
  recent: Video[];
}

export interface FolderView {
  name: string;
  folders: { path: string; name: string }[];
  videos: Video[];
  latest: Video | null;
}

export interface Details {
  durationMs: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  channels: number | null;
  sampleRate: number | null;
  subtitleCount: number;
}

export type BlockReason = "missing" | "changed" | "noRecycleBin" | "tooLarge" | "failed";

export interface Blocked {
  path: string;
  reason: BlockReason;
}

export type Fit = "contain" | "cover" | "stretch";
export type ActiveSubtitle = { kind: "off" } | { kind: "embedded"; id: number } | { kind: "external" };

export interface SubtitleState {
  active: ActiveSubtitle;
  embedded: { id: number; label: string }[];
  external: { name: string; languages: { id: string; label: string }[]; language: string } | null;
  failure: "invalid" | "unreadable" | null;
  delayMs: number;
  size: number;
}

export interface Session {
  path: string;
  title: string;
  positionMs: number;
  durationMs: number;
  paused: boolean;
  loading: boolean;
  ended: boolean;
  failure: "missing" | "unplayable" | null;
  resumedFromMs: number;
  nextTitle: string | null;
  subtitle: SubtitleState;
}

export interface PlayerState {
  session: Session | null;
  volume: number;
  muted: boolean;
  rate: number;
  fit: Fit;
}

export const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const fineStepsPerRate = 20;

// 지금 속도보다 빠르거나 느린 다음 단계. 0.05 단위로 고른 값에서도 가까운 단계로 간다. 양 끝에서는 그대로 둔다.
export const nextRate = (rate: number, direction: 1 | -1) =>
  (direction > 0 ? rates.find((step) => step > rate) : rates.findLast((step) => step < rate)) ?? rate;

// 0.05를 거듭 더하면 1.0000000000000002처럼 어긋나므로 정수 칸으로 계산한다.
export const fineRate = (rate: number, direction: 1 | -1) =>
  Math.min(rates[rates.length - 1], Math.max(rates[0], (Math.round(rate * fineStepsPerRate) + direction) / fineStepsPerRate));

export const api = {
  takeStartup: () => invoke<{ warnings: string[]; opened: string | null }>("take_startup"),
  loadHome: () => invoke<Home>("load_home"),
  loadFolder: (path: string) => invoke<FolderView>("load_folder", { path }),
  readDurations: (paths: string[]) => invoke<(number | null)[]>("read_durations", { paths }),
  addFolders: (paths: string[]) => invoke<number>("add_folders", { paths }),
  removeFolder: (path: string) => invoke<void>("remove_folder", { path }),
  setFolderSort: (sort: FolderSort) => invoke<void>("set_folder_sort", { sort }),
  loadVideo: (path: string) => invoke<Video>("load_video", { path }),
  loadDetails: (path: string) => invoke<Details | null>("load_details", { path }),
  reveal: (path: string) => invoke<void>("reveal", { path }),
  deleteVideos: (videos: Video[]) =>
    invoke<{ blocked: Blocked[]; moved: string[]; failed: Blocked[] }>("delete_videos", {
      targets: videos.map((video) => ({ path: video.path, bytes: video.file?.bytes ?? 0, modifiedMs: video.file?.modifiedMs ?? 0 })),
    }),
  removeRecords: (paths: string[]) => invoke<void>("remove_records", { paths }),
  undoRemoval: () => invoke<string[]>("undo_removal"),
  sortDropped: (paths: string[]) =>
    invoke<{ folders: string[]; video: string | null; subtitle: string | null }>("sort_dropped", { paths }),
};

export const player = {
  state: () => invoke<PlayerState>("player_state"),
  open: (path: string, fromStart = false) => invoke<void>("open_video", { path, fromStart }),
  reopenMoved: (from: string, to: string) => invoke<void>("reopen_moved", { from, to }),
  openNext: () => invoke<void>("open_next"),
  close: () => invoke<void>("close_player"),
  setPaused: (paused: boolean) => invoke<void>("set_paused", { paused }),
  drag: (positionMs: number) => invoke<void>("drag_to", { positionMs: Math.round(positionMs) }),
  seek: (positionMs: number) => invoke<void>("seek_to", { positionMs: Math.round(positionMs) }),
  cancelDrag: () => invoke<void>("cancel_drag"),
  skip: (deltaMs: number) => invoke<void>("skip", { deltaMs }),
  changeVolume: (step: number) => invoke<number>("change_volume", { step }),
  setVolume: (volume: number, muted: boolean) => invoke<void>("set_volume", { volume: Math.round(volume), muted }),
  setRate: (rate: number) => invoke<void>("set_rate", { rate }),
  setFit: (fit: Fit) => invoke<void>("set_fit", { fit }),
  liftSubtitle: (lifted: boolean) => invoke<void>("lift_subtitle", { lifted }),
  subtitleOff: () => invoke<void>("subtitle_off"),
  subtitleEmbedded: (id: number) => invoke<void>("subtitle_embedded", { id }),
  subtitleExternal: (language: string | null) => invoke<void>("subtitle_external", { language }),
  loadSubtitle: (path: string) => invoke<void>("load_subtitle", { path }),
  setSubtitleDelay: (delayMs: number) => invoke<void>("set_subtitle_delay", { delayMs }),
  setSubtitleSize: (size: number) => invoke<void>("set_subtitle_size", { size }),
};

const videoExtensions = [
  "mp4", "m4v", "mkv", "webm", "mov", "avi", "wmv", "flv", "mpg", "mpeg", "3gp", "3g2", "ts", "mts", "m2ts", "vob", "ogv", "asf",
  "m2v", "mxf",
];

export const pickVideo = () => open({ title: "영상 열기", filters: [{ name: "영상", extensions: videoExtensions }] });
export const pickFolders = () => open({ title: "폴더 추가", directory: true, multiple: true });
export const pickSubtitle = () =>
  open({ title: "자막 파일 열기", filters: [{ name: "자막", extensions: ["srt", "smi", "sami", "vtt", "ass", "ssa"] }] });

export function thumbUrl(video: Video): string | null {
  if (!video.file) return null;
  return `http://thumb.localhost/${encodeURIComponent(video.path)}?v=${video.file.bytes}-${video.file.modifiedMs}`;
}

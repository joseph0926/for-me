import { invoke } from "@tauri-apps/api/core";

/** 화면 좌표. macOS는 포인트, Windows는 물리 픽셀을 쓴다. */
export type ScreenRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type WindowTarget = {
  /** 운영체제의 창 식별자 */
  id: number;
  title: string;
  bounds: ScreenRect;
};

export type Target = { kind: "region"; rect: ScreenRect } | { kind: "window"; id: number };

/** `elapsedMs`는 녹화 중일 때 Rust가 잰 녹화 경과 시간이다. */
export type ViewSession = { id: number; format: "GIF" | "MP4" | null; saving: boolean; error: string | null; elapsedMs: number | null };
export const viewSession = () => invoke<ViewSession | null>("view_session");
export type OverlayFrame = { left: number; top: number; unitsPerPoint: number; pixelsPerPoint: number };
export const readOverlayFrame = () => invoke<OverlayFrame>("overlay_frame");
export const listWindows = () => invoke<WindowTarget[]>("list_windows");
export const cancelSelection = (id: number) => invoke<void>("cancel_selection", { id });
export const startRecording = (id: number, target: Target) => invoke<void>("start_recording", { id, target });
export const stopRecording = (id: number) => invoke<string>("stop_recording", { id });
export const cancelRecording = (id: number) => invoke<void>("cancel_recording", { id });

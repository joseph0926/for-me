import type { ViewRecord } from "./reading.ts";

function tauri() {
  const api = window.__TAURI__;
  if (!api) throw new Error("Linemark 안에서만 열 수 있습니다.");
  return api;
}

export async function loadNotes(): Promise<unknown> {
  return tauri().core.invoke<unknown>("load_notes");
}

export type Selection = { line: number; name: string };
export type Definition = { file: string; line: number; lines: string[]; truncated: boolean };

export async function loadDefinition(noteId: string, trail: Selection[]) {
  return tauri().core.invoke<Definition | null>("load_definition", { noteId, trail });
}

export async function recordView(view: ViewRecord): Promise<void> {
  await tauri().core.invoke<void>("record_view", { view });
}

/** 읽을거리 파일이 바뀔 때마다 부른다. 돌려준 함수를 부르면 더 듣지 않는다. */
export function onNotesChanged(handler: () => void): () => void {
  let stopped = false;
  let unlisten: (() => void) | null = null;
  window.__TAURI__?.event.listen("notes-changed", handler).then((stop) => {
    if (stopped) stop();
    else unlisten = stop;
  }, console.error);
  return () => {
    stopped = true;
    unlisten?.();
  };
}

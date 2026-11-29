// Rust 쪽 명령(src-tauri/src/main.rs)과 주고받는 값. 원본을 바꾸는 명령은 항목마다 결과를 돌려준다.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

import type { ColorTag, MediaItem, MediaKind } from "./library";

export interface FolderView {
  id: string;
  name: string;
  missing: string | null;
}

export interface Meta {
  favorite: boolean;
  colorTag: ColorTag | null;
  note: string;
  tags: string[];
  rating: number;
}

export interface Scanned {
  path: string;
  kind: MediaKind;
  name: string;
  width: number;
  height: number;
  bytes: number;
  takenAt: string | null;
  createdMs: number;
  folderId: string;
}

interface ItemView extends Scanned {
  meta: Meta;
  trashedPath: string | null;
}

export interface LibraryView {
  folders: FolderView[];
  items: ItemView[];
  unreadable: number;
  notice: string | null;
}

export interface OpResult {
  path: string;
  newPath: string | null;
  error: string | null;
}

function localStamp(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/// 읽은 항목을 화면 항목으로 바꾼다. 찍은 날이 없으면 파일을 만든 시각을 쓴다.
export function toItems(view: LibraryView): MediaItem[] {
  const names = new Map(view.folders.map((folder) => [folder.id, folder.name]));
  const byCreated = [...view.items].sort((a, b) => a.createdMs - b.createdMs);
  const order = new Map(byCreated.map((item, index) => [item.path, index + 1]));
  return view.items.map((item) => fromScanned(item, item.meta, item.trashedPath, names, order.get(item.path) ?? 0));
}

export function fromScanned(
  item: Scanned,
  meta: Meta,
  trashedPath: string | null,
  folderNames: Map<string, string>,
  addedOrder: number,
): MediaItem {
  const shownPath = trashedPath ?? item.path;
  return {
    id: item.path,
    path: item.path,
    trashedPath,
    kind: item.kind,
    src: convertFileSrc(shownPath),
    name: item.name,
    width: item.width,
    height: item.height,
    bytes: item.bytes,
    takenAt: item.takenAt ?? localStamp(item.createdMs),
    createdMs: item.createdMs,
    folder: folderNames.get(item.folderId) ?? "",
    folderId: item.folderId,
    tags: meta.tags,
    rating: meta.rating,
    favorite: meta.favorite,
    colorTag: meta.colorTag,
    note: meta.note,
    trashed: trashedPath !== null,
    addedOrder,
  };
}

export function toScanned(item: MediaItem): Scanned {
  return {
    path: item.path,
    kind: item.kind,
    name: item.name,
    width: item.width,
    height: item.height,
    bytes: item.bytes,
    takenAt: item.takenAt,
    createdMs: item.createdMs,
    folderId: item.folderId,
  };
}

export function metaOf(item: MediaItem): Meta {
  return { favorite: item.favorite, colorTag: item.colorTag, note: item.note, tags: item.tags, rating: item.rating };
}

export const loadLibrary = () => invoke<LibraryView>("load_library");
export const removeFolder = (id: string) => invoke<LibraryView>("remove_folder", { id });
export const saveMeta = (meta: Record<string, Meta>) => invoke<void>("save_meta", { meta });
export const trashItems = (items: Scanned[]) => invoke<OpResult[]>("trash_items", { items });
export const restoreItems = (paths: string[]) => invoke<OpResult[]>("restore_items", { paths });
export const deleteForever = (paths: string[]) => invoke<OpResult[]>("delete_forever", { paths });
export const renameItem = (path: string, name: string) => invoke<string>("rename_item", { path, name });
export const moveItems = (paths: string[], folderId: string) => invoke<OpResult[]>("move_items", { paths, folderId });

/// 폴더를 고른다. 취소하면 null이다.
export async function chooseAndAddFolder(): Promise<LibraryView | null> {
  const picked = await open({ directory: true, multiple: false });
  if (typeof picked !== "string") return null;
  return invoke<LibraryView>("add_folder", { path: picked });
}

export { convertFileSrc };

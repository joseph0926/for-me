// Rust 쪽 명령(src-tauri/src/main.rs)과 주고받는 값. 원본을 바꾸는 명령은 항목마다 결과를 돌려준다.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

import { versionedSource, type ColorTag, type MediaItem, type MediaKind } from "./library";

export interface FolderView {
  id: string;
  name: string;
  missing: string | null;
  path: string;
  hidden: boolean;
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
  stillPreview: boolean;
  name: string;
  width: number;
  height: number;
  bytes: number;
  modifiedMs: number;
  takenAt: string | null;
  createdMs: number;
  folderId: string;
}

interface ItemView extends Scanned {
  meta: Meta;
  trashedPath: string | null;
}

export interface LibraryView {
  revision: number;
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
  const folders = new Map(view.folders.map((folder) => [folder.id, folder]));
  return view.items.map((item, index) => fromScanned(item, item.meta, item.trashedPath, folders.get(item.folderId), index + 1));
}

export function fromScanned(item: Scanned, meta: Meta, trashedPath: string | null, folder?: FolderView, trashOrder = 0): MediaItem {
  const shownPath = trashedPath ?? item.path;
  const root = folder?.path ?? "";
  const relative = root ? item.path.slice(root.replace(/\/$/, "").length + 1) : "";
  return {
    id: item.path,
    path: item.path,
    trashedPath,
    trashOrder: trashedPath ? trashOrder : 0,
    kind: item.kind,
    stillPreview: item.stillPreview,
    src: versionedSource(convertFileSrc(shownPath), item),
    modifiedMs: item.modifiedMs,
    name: item.name,
    width: item.width,
    height: item.height,
    bytes: item.bytes,
    takenAt: item.takenAt ?? localStamp(item.createdMs || item.modifiedMs),
    createdMs: item.createdMs,
    folder: folder?.name ?? "",
    folderId: item.folderId,
    tags: meta.tags,
    rating: meta.rating,
    favorite: meta.favorite,
    colorTag: meta.colorTag,
    note: meta.note,
    trashed: trashedPath !== null,
    root,
    dir: relative.slice(0, Math.max(0, relative.lastIndexOf("/"))),
  };
}

export function toScanned(item: MediaItem): Scanned {
  return {
    path: item.path,
    modifiedMs: item.modifiedMs,
    kind: item.kind,
    stillPreview: item.stillPreview,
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
export const moveItems = (paths: string[], destination: string | null) => invoke<OpResult[]>("move_items", { paths, destination });

/// 폴더를 고른다. 취소하면 null이다.
export const addFolders = (paths: string[]) => invoke<LibraryView>("add_folders", { paths });
export const setFolderHidden = (id: string, hidden: boolean) => invoke<LibraryView>("set_folder_hidden", { id, hidden });
export const canEdit = (item: MediaItem) => !item.trashed && /\.(png|jpe?g|gif|webp)$/i.test(item.path);
export const showFile = (item: MediaItem, edit: boolean) =>
  invoke<void>("show_file", { path: item.trashedPath ?? item.path, edit });

export async function chooseAndAddFolder(): Promise<LibraryView | null> {
  const picked = await open({ directory: true, multiple: true });
  if (!picked?.length) return null;
  return addFolders(picked);
}

export { convertFileSrc };

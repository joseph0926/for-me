// Rust 쪽 명령과 이벤트. 받은 항목을 화면의 MediaItem으로 바꾼다.
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { colorTags, type ColorTag, type EditAction, type MediaItem, type MediaKind } from "./library";

interface ItemDto {
  id: string;
  kind: MediaKind;
  path: string;
  version: string;
  fileName: string;
  title: string | null;
  root: string;
  dir: string;
  width: number;
  height: number;
  bytes: number;
  modifiedMs: number;
  createdMs: number;
  exifTaken: string | null;
  duration: number | null;
  palette: string[] | null;
  note: string;
  tags: string[];
  rating: number;
  favorite: boolean;
  colorTag: string | null;
  trashed: boolean;
  trashOrder: number;
}

export interface Library {
  roots: string[];
  // 모든 항목처럼 여러 폴더를 모아 보는 곳에서 뺄 보관함 폴더.
  hiddenRoots: string[];
  items: MediaItem[];
  // 썸네일을 이미 만든 항목의 대표 색.
  palettes: Record<string, string[]>;
  warnings: string[];
}

export async function loadLibrary(): Promise<Library> {
  const raw = await invoke<{ roots: string[]; hiddenRoots: string[]; items: ItemDto[]; warnings: string[] }>("load_library");
  const palettes: Record<string, string[]> = {};
  for (const dto of raw.items) {
    if (dto.palette) palettes[dto.id] = dto.palette;
  }
  return { roots: raw.roots, hiddenRoots: raw.hiddenRoots, items: raw.items.map(toItem), palettes, warnings: raw.warnings };
}

export interface ExternalView {
  items: MediaItem[];
  // 지금 보는 항목.
  id: string;
  palettes: Record<string, string[]>;
}

// 보관함 밖의 파일을 같은 폴더의 항목과 함께 연다. 보관함에는 더하지 않는다.
export async function openExternal(path: string, show: (view: ExternalView) => void): Promise<ExternalView> {
  const first = new Channel<ItemDto>((item) => {
    show({ items: [toItem(item)], id: item.id, palettes: item.palette ? { [item.id]: item.palette } : {} });
  });
  const raw = await invoke<{ items: ItemDto[]; index: number }>("open_external", { path, first });
  const palettes: Record<string, string[]> = {};
  for (const dto of raw.items) {
    if (dto.palette) palettes[dto.id] = dto.palette;
  }
  return { items: raw.items.map(toItem), id: raw.items[raw.index].id, palettes };
}

export const takeOpenedFile = () => invoke<string | null>("take_opened_file");

export const editInScreenNote = (id: string) => invoke<void>("edit_in_screen_note", { id });

// Screen Note가 여는 형식(PNG, JPEG, WebP, GIF). 편집 단추는 이 형식에만 둔다.
export function canEditInScreenNote(item: MediaItem): boolean {
  return /\.(png|jpe?g|webp|gif)$/i.test(item.fileName);
}

// 이미 켜져 있을 때 Windows에서 "열기"로 연 파일.
export function onOpenFile(handler: (path: string) => void): Promise<UnlistenFn> {
  return listen<string>("open:file", (event) => handler(event.payload));
}

function toItem(dto: ItemDto): MediaItem {
  return {
    id: dto.id,
    kind: dto.kind,
    src: convertFileSrc(dto.path),
    // 파일이 바뀌면 저장된 썸네일 대신 새 썸네일을 받는다.
    thumb: `${convertFileSrc(dto.id, "thumb")}?v=${encodeURIComponent(dto.version)}`,
    path: dto.path,
    name: dto.title ?? dto.fileName,
    fileName: dto.fileName,
    root: dto.root,
    dir: dto.dir,
    width: dto.width,
    height: dto.height,
    bytes: dto.bytes,
    takenAt: dto.exifTaken ?? localMinute(dto.modifiedMs),
    modifiedMs: dto.modifiedMs,
    createdMs: dto.createdMs,
    trashOrder: dto.trashOrder,
    addedAt: dto.createdMs || dto.modifiedMs,
    duration: dto.duration ?? undefined,
    tags: dto.tags,
    rating: dto.rating,
    favorite: dto.favorite,
    colorTag: colorTags.includes(dto.colorTag as ColorTag) ? (dto.colorTag as ColorTag) : null,
    note: dto.note,
    trashed: dto.trashed,
  };
}

function localMinute(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export type MetaOp = Exclude<EditAction, { type: "toggleFavorite" }>;

export const applyMeta = (op: MetaOp) => invoke<void>("apply_meta", { op });

export const addRoots = (paths: string[]) => invoke<{ added: string[]; skipped: string[] }>("add_roots", { paths });

export const removeRoot = (path: string) => invoke<void>("remove_root", { path });

export const setRootHidden = (path: string, hidden: boolean) => invoke<void>("set_root_hidden", { path, hidden });

export const deleteFiles = (ids: string[]) => invoke<{ deleted: string[]; failed: string[] }>("delete_files", { ids });

export const moveFiles = (ids: string[], dest: string) => invoke<{ moved: string[]; failed: string[] }>("move_files", { ids, dest });

export const reveal = (id: string) => invoke<void>("reveal", { id });

export function onLibraryChanged(handler: () => void): Promise<UnlistenFn> {
  return listen("library:changed", handler);
}

export function onPalettes(handler: (updates: { id: string; palette: string[] }[]) => void): Promise<UnlistenFn> {
  return listen<{ id: string; palette: string[] }[]>("thumbs:palettes", (event) => handler(event.payload));
}

// 보관함 항목과 그 변경, 보는 위치(폴더 등)와 거르기, 정렬, 날짜 묶음 계산.
export type MediaKind = "image" | "video" | "gif";

// 고른 폴더에서 읽은 항목. id는 원본 경로다.
export interface MediaSeed {
  id: string;
  // 원본 경로. 앱 안 휴지통에 있으면 되돌릴 자리다.
  path: string;
  // 앱 안 휴지통에 있으면 Finder 휴지통 안 위치
  trashedPath: string | null;
  kind: MediaKind;
  // 화면이 읽는 주소(Tauri asset 프로토콜). 휴지통에 있으면 휴지통 안 파일을 가리킨다.
  src: string;
  name: string;
  width: number;
  height: number;
  bytes: number;
  // 찍은 날. 분까지의 지역 시각 문자열(YYYY-MM-DDTHH:mm)이다.
  takenAt: string;
  // 파일을 만든 시각(밀리초)
  createdMs: number;
  // 폴더 이름(목록과 옮기기 메뉴에 보이는 값)과 고른 폴더의 id
  folder: string;
  folderId: string;
  tags: string[];
  rating: number;
  // 초. 동영상만 있고, 화면이 재생기로 읽어 채운다.
  duration?: number;
}

export const colorTags = ["red", "orange", "yellow", "green", "blue", "purple", "gray"] as const;
export type ColorTag = (typeof colorTags)[number];

export interface MediaItem extends MediaSeed {
  favorite: boolean;
  colorTag: ColorTag | null;
  note: string;
  trashed: boolean;
  // 보관함에 들어온 순서(파일을 만든 순서). 최근 추가 목록이 이 값으로 고른다.
  addedOrder: number;
}

export type Place =
  | { type: "all" }
  | { type: "favorites" }
  | { type: "recent" }
  | { type: "trash" }
  | { type: "folder"; name: string };

export interface Filters {
  // null이면 모든 형식을 보여 준다.
  kind: MediaKind | null;
  color: string | null;
  tags: string[];
  minRating: number;
  query: string;
}

export const emptyFilters: Filters = { kind: null, color: null, tags: [], minRating: 0, query: "" };

// 기준마다 방향을 하나로 정해 둔다(tastepin 정렬): 찍은 날과 크기, 별점은 큰 쪽이 위, 이름은 가나다순.
export const sortKeys = ["taken", "name", "bytes", "rating"] as const;
export type SortKey = (typeof sortKeys)[number];

export const sortLabels: Record<SortKey, string> = {
  taken: "찍은 날순",
  name: "이름순",
  bytes: "큰 파일순",
  rating: "별점순",
};

export const kindLabels: Record<MediaKind, string> = { image: "이미지", video: "동영상", gif: "GIF" };

export const recentCount = 12;

export type LibraryAction =
  | { type: "replaceAll"; items: MediaItem[] }
  // 원본 경로가 바뀐 항목(이름 바꾸기, 옮기기, 휴지통과 되돌리기). id도 새 경로로 바뀐다.
  | { type: "relocate"; changes: { id: string; next: Partial<MediaItem> }[] }
  | { type: "patch"; ids: string[]; patch: Partial<Pick<MediaItem, "favorite" | "colorTag" | "rating">> }
  | { type: "toggleFavorite"; ids: string[] }
  | { type: "note"; id: string; note: string }
  | { type: "addTag"; ids: string[]; tag: string }
  | { type: "removeTag"; id: string; tag: string }
  | { type: "deleteForever"; ids: string[] }
  // 재생기가 읽은 동영상의 크기와 길이
  | { type: "videoInfo"; id: string; width: number; height: number; duration: number };

export function libraryReducer(items: MediaItem[], action: LibraryAction): MediaItem[] {
  switch (action.type) {
    case "replaceAll":
      return action.items;
    case "relocate": {
      const changes = new Map(action.changes.map((change) => [change.id, change.next]));
      return items.map((item) => (changes.has(item.id) ? { ...item, ...changes.get(item.id) } : item));
    }
    case "videoInfo":
      return items.map((item) =>
        item.id === action.id ? { ...item, width: action.width, height: action.height, duration: action.duration } : item,
      );
    case "patch": {
      const ids = new Set(action.ids);
      return items.map((item) => (ids.has(item.id) ? { ...item, ...action.patch } : item));
    }
    case "toggleFavorite": {
      const ids = new Set(action.ids);
      // 여러 장 중 하나라도 즐겨찾기가 아니면 모두 즐겨찾기로, 모두 즐겨찾기면 모두 뺀다.
      const targets = items.filter((item) => ids.has(item.id));
      const next = targets.some((item) => !item.favorite);
      return items.map((item) => (ids.has(item.id) ? { ...item, favorite: next } : item));
    }
    case "note":
      return items.map((item) => (item.id === action.id ? { ...item, note: action.note } : item));
    case "addTag": {
      const ids = new Set(action.ids);
      return items.map((item) =>
        ids.has(item.id) && !item.tags.includes(action.tag) ? { ...item, tags: [...item.tags, action.tag] } : item,
      );
    }
    case "removeTag":
      return items.map((item) =>
        item.id === action.id ? { ...item, tags: item.tags.filter((tag) => tag !== action.tag) } : item,
      );
    case "deleteForever": {
      const ids = new Set(action.ids);
      return items.filter((item) => !ids.has(item.id));
    }
  }
}

export function placeLabel(place: Place): string {
  switch (place.type) {
    case "all":
      return "모든 항목";
    case "favorites":
      return "즐겨찾기";
    case "recent":
      return "최근 추가";
    case "trash":
      return "휴지통";
    case "folder":
      return place.name;
  }
}

export function samePlace(a: Place, b: Place): boolean {
  return a.type === b.type && (a.type !== "folder" || a.name === (b as { name: string }).name);
}

export function itemsInPlace(items: MediaItem[], place: Place): MediaItem[] {
  if (place.type === "trash") return items.filter((item) => item.trashed);
  const alive = items.filter((item) => !item.trashed);
  switch (place.type) {
    case "all":
      return alive;
    case "favorites":
      return alive.filter((item) => item.favorite);
    case "recent":
      return [...alive].sort((a, b) => b.addedOrder - a.addedOrder).slice(0, recentCount);
    case "folder":
      return alive.filter((item) => item.folder === place.name);
  }
}

export function applyFilters(
  items: MediaItem[],
  filters: Filters,
  matchesColor: (item: MediaItem, color: string) => boolean,
): MediaItem[] {
  const query = filters.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.kind && item.kind !== filters.kind) return false;
    if (filters.minRating > 0 && item.rating < filters.minRating) return false;
    if (filters.tags.length > 0 && !filters.tags.every((tag) => item.tags.includes(tag))) return false;
    if (filters.color && !matchesColor(item, filters.color)) return false;
    if (query && !`${item.name} ${item.tags.join(" ")} ${item.note}`.toLowerCase().includes(query)) return false;
    return true;
  });
}

export function sortItems(items: MediaItem[], key: SortKey): MediaItem[] {
  const sorted = [...items];
  switch (key) {
    case "taken":
      return sorted.sort((a, b) => b.takenAt.localeCompare(a.takenAt));
    case "name":
      return sorted.sort((a, b) => a.name.localeCompare(b.name, "ko"));
    case "bytes":
      return sorted.sort((a, b) => b.bytes - a.bytes);
    case "rating":
      return sorted.sort((a, b) => b.rating - a.rating || b.takenAt.localeCompare(a.takenAt));
  }
}

export interface Group {
  key: string;
  label: string;
  year: string | null;
  items: MediaItem[];
}

// 찍은 날 순서일 때만 달마다 묶는다. 다른 정렬은 묶음 하나로 둔다.
export function groupItems(items: MediaItem[], key: SortKey): Group[] {
  if (key !== "taken") return [{ key: "all", label: "", year: null, items }];
  const groups: Group[] = [];
  for (const item of items) {
    const month = item.takenAt.slice(0, 7);
    const last = groups.at(-1);
    if (last?.key === month) last.items.push(item);
    else groups.push({ key: month, label: `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`, year: month.slice(0, 4), items: [item] });
  }
  return groups;
}

export function allTags(items: MediaItem[]): string[] {
  return [...new Set(items.flatMap((item) => item.tags))].sort((a, b) => a.localeCompare(b, "ko"));
}

export function thumbSrc(item: MediaItem): string {
  return item.src;
}

export function countByKind(items: MediaItem[]): Record<MediaKind, number> {
  const counts: Record<MediaKind, number> = { image: 0, video: 0, gif: 0 };
  for (const item of items) counts[item.kind] += 1;
  return counts;
}

// 형식별 개수를 "사진 4, 동영상 1"처럼 적는다. 없는 형식은 뺀다. 머리줄, 달 머리글, 정보 패널이 같은 꼴을 쓴다.
export function kindSummary(counts: Record<MediaKind, number>): string {
  return [
    counts.image > 0 && `사진 ${counts.image.toLocaleString()}`,
    counts.video > 0 && `동영상 ${counts.video.toLocaleString()}`,
    counts.gif > 0 && `GIF ${counts.gif.toLocaleString()}`,
  ]
    .filter(Boolean)
    .join(", ");
}

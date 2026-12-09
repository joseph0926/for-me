export const sortKeys = ["modified", "created", "name"] as const;
export type SortKey = (typeof sortKeys)[number];
export const sortLabels = { modified: "수정 시간", created: "생성 시간", name: "이름순" };
export interface SortPreference {
  key: SortKey;
  reversed: Record<SortKey, boolean>;
}

export const defaultSort: SortPreference = {
  key: "modified",
  reversed: { modified: false, created: false, name: false },
};

export function readSort(): SortPreference {
  try {
    const value = JSON.parse(localStorage.getItem("gallery.sort") ?? "null");
    if (value && sortKeys.includes(value.key) && sortKeys.every(key => typeof value.reversed?.[key] === "boolean")) {
      return value;
    }
  } catch { /* 설정을 읽을 수 없으면 기본 정렬로 연다. */ }
  return defaultSort;
}

export function directionLabel(key: SortKey, reversed: boolean): string {
  if (key === "name") return reversed ? "역순" : "가나다순";
  return reversed ? "오래된순" : "최신순";
}

export function sortEntries(sort: SortPreference, select: (sort: SortPreference) => void) {
  return [
    ...sortKeys.map(key => ({
      key, label: sortLabels[key], checked: sort.key === key,
      onSelect: () => select({ ...sort, key }),
    })),
    ...[false, true].map(reversed => ({
      key: String(reversed), label: directionLabel(sort.key, reversed), checked: sort.reversed[sort.key] === reversed,
      onSelect: () => select({ ...sort, reversed: { ...sort.reversed, [sort.key]: reversed } }),
    })),
  ];
}

interface SortItem {
  modifiedMs: number;
  createdMs: number;
  name: string;
  path: string;
  trashOrder: number;
  tags: string[];
  note: string;
}

export interface ItemGroup<T> {
  key: string;
  label: string;
  year: string | null;
  items: T[];
}

const names = new Intl.Collator("ko", { numeric: true });

function compareTime(a: number, b: number, reversed: boolean): number {
  if (a === 0 || b === 0) return Number(a === 0) - Number(b === 0);
  return reversed ? a - b : b - a;
}

function compareItems(a: SortItem, b: SortItem, sort: SortPreference): number {
  const { key, reversed } = sort;
  const modified = compareTime(a.modifiedMs, b.modifiedMs, key === "modified" && reversed.modified);
  const created = compareTime(a.createdMs, b.createdMs, key === "created" && reversed.created);
  const time = key === "created" ? created || modified : modified || created;
  if (key !== "name" && time) return time;
  const name = names.compare(a.name, b.name) * (key === "name" && reversed.name ? -1 : 1);
  return name || time || names.compare(a.path, b.path) || (a.path < b.path ? -1 : Number(a.path > b.path));
}

function searchRank(item: SortItem, query: string): number {
  const name = item.name.toLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(query)) return 2;
  if (item.tags.some(tag => tag.toLowerCase().includes(query))) return 3;
  return 4;
}

export function orderedGroups<T extends SortItem>(items: T[], sort: SortPreference, trash: boolean, searchText: string): ItemGroup<T>[] {
  const query = searchText.trim().toLowerCase();
  const ordered = [...items].sort((a, b) => {
    if (trash) return b.trashOrder - a.trashOrder || compareItems(a, b, defaultSort);
    if (query) return searchRank(a, query) - searchRank(b, query) || compareItems(a, b, defaultSort);
    return compareItems(a, b, sort);
  });
  if (trash || query || sort.key === "name") return [{ key: "all", label: "", year: null, items: ordered }];
  const groups: ItemGroup<T>[] = [];
  for (const item of ordered) {
    const ms = sort.key === "modified" ? item.modifiedMs : item.createdMs;
    const date = new Date(ms);
    const year = ms ? String(date.getFullYear()) : null;
    const month = date.getMonth() + 1;
    const key = year ? year + "-" + month : "unknown";
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, year, label: year ? year + "년 " + month + "월" : "시간 정보 없음", items: [item] });
  }
  return groups;
}

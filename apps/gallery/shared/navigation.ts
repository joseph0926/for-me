export interface SelectMods {
  toggle: boolean;
  range: boolean;
}

export function selectItems(ids: string[], selected: string[], anchor: string | null, id: string, mods: SelectMods) {
  if (mods.range && anchor && ids.includes(anchor)) {
    const [from, to] = [ids.indexOf(anchor), ids.indexOf(id)].sort((a, b) => a - b);
    const span = ids.slice(from, to + 1);
    return { anchor, selected: mods.toggle ? [...new Set([...selected, ...span])] : span };
  }
  const toggled = selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id];
  return { anchor: id, selected: mods.toggle ? toggled : [id] };
}

export function visibleItems<T extends { id: string }>(ordered: T[], selected: string[], requested: string | null) {
  const ids = ordered.map((item) => item.id);
  const selection = new Set(selected);
  const visibleSelection = ordered.filter((item) => selection.has(item.id));
  const viewerIndex = requested === null ? -1 : ids.indexOf(requested);
  return {
    orderedIds: ids, visibleSelection, selectedSet: new Set(visibleSelection.map((item) => item.id)),
    viewerIndex, viewerId: viewerIndex < 0 ? null : requested,
  };
}

export function afterRemoval(ids: string[], index: number, removed: string[]) {
  const skip = new Set(removed);
  return ids.slice(index + 1).find((id) => !skip.has(id))
    ?? ids.slice(0, index).reverse().find((id) => !skip.has(id)) ?? null;
}

interface GridActions {
  select: (id: string, mods: SelectMods) => void;
  clear: () => void;
  selectAll: (ids: string[]) => void;
  open: (id: string) => void;
  trash: (ids: string[]) => void;
  favorite: (ids: string[]) => void;
  rate: (ids: string[], rating: number) => void;
  toggleInfo: () => void;
}

export function gridKey(event: KeyboardEvent, orderedIds: string[], selected: Set<string>, focusId: string | null,
  inTrash: boolean, actions: GridActions) {
  const target = event.target as HTMLElement;
  if (target.closest("input, textarea, select, [role='menu']")) return;
  const ids = [...selected];
  const current = focusId && orderedIds.includes(focusId) ? focusId : null;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && key === "a") {
    event.preventDefault();
    actions.selectAll(orderedIds);
  } else if (event.key.startsWith("Arrow")) {
    event.preventDefault();
    const next = neighbour(current, event.key, orderedIds);
    if (next) actions.select(next, { toggle: false, range: event.shiftKey });
  } else if ((key === "enter" || key === " ") && current && !inTrash) {
    event.preventDefault();
    actions.open(current);
  } else if (key === "escape") actions.clear();
  else if (key === "delete" && ids.length && !inTrash) actions.trash(ids);
  else if (key === "f" && ids.length) actions.favorite(ids);
  else if (/^[0-5]$/.test(key) && ids.length) actions.rate(ids, Number(key));
  else if (key === "i") actions.toggleInfo();
}

// 방향키로 옮길 다음 항목. 위아래는 화면에서 바로 위나 아래 줄 중 가로 가운데가 가장 가까운 칸이다.
function neighbour(current: string | null, key: string, ids: string[]): string | null {
  if (ids.length === 0) return null;
  if (!current) return ids[0];
  const index = ids.indexOf(current);
  if (key === "ArrowLeft") return ids[Math.max(0, index - 1)];
  if (key === "ArrowRight") return ids[Math.min(ids.length - 1, index + 1)];
  const cells = Array.from(document.querySelectorAll<HTMLElement>("[data-item]"), (tile) => ({
    id: tile.dataset.item!, rect: tile.getBoundingClientRect(),
  })).filter(({ rect }) => rect.width > 0 && rect.height > 0);
  const from = cells.find((cell) => cell.id === current)?.rect;
  if (!from) return current;
  const centerX = from.left + from.width / 2;
  const down = key === "ArrowDown";
  const candidates = cells.filter(({ rect }) => (down ? rect.top > from.bottom - 2 : rect.bottom < from.top + 2));
  if (candidates.length === 0) return current;
  const nearestRowTop = down
    ? Math.min(...candidates.map(({ rect }) => rect.top))
    : Math.max(...candidates.map(({ rect }) => rect.top));
  const row = candidates.filter(({ rect }) => Math.abs(rect.top - nearestRowTop) < 2);
  row.sort((a, b) => Math.abs(a.rect.left + a.rect.width / 2 - centerX) - Math.abs(b.rect.left + b.rect.width / 2 - centerX));
  return row[0].id;
}

export const colorTags = ["red", "orange", "yellow", "green", "blue", "purple", "gray"] as const;
export type ColorTag = (typeof colorTags)[number];

export interface PhotoMeta {
  favorite: boolean;
  colorTag: ColorTag | null;
  note: string;
  tags: string[];
  rating: number;
}

export type PhotoEdit<Patch = Partial<Pick<PhotoMeta, "favorite" | "rating" | "colorTag">>> =
  | { type: "patch"; ids: string[]; patch: Patch }
  | { type: "note"; id: string; note: string }
  | { type: "addTag"; ids: string[]; tag: string }
  | { type: "removeTag"; id: string; tag: string };

// 저장을 기다리는 동안 목록이 바뀌어도 사용자가 고른 값으로 저장한다.
export function favoriteEdit(pool: { id: string; favorite: boolean }[], ids: string[]) {
  const selected = new Set(ids);
  const favorite = pool.some((item) => selected.has(item.id) && !item.favorite);
  return { type: "patch" as const, ids, patch: { favorite } };
}

export function applyEdit<T extends PhotoMeta & { id: string }>(items: T[], action: PhotoEdit): T[] {
  switch (action.type) {
    case "patch": {
      const ids = new Set(action.ids);
      return items.map((item) => ids.has(item.id) ? { ...item, ...action.patch } : item);
    }
    case "note":
      return items.map((item) => item.id === action.id ? { ...item, note: action.note } : item);
    case "addTag": {
      const ids = new Set(action.ids);
      return items.map((item) => ids.has(item.id) && !item.tags.includes(action.tag)
        ? { ...item, tags: [...item.tags, action.tag] } : item);
    }
    case "removeTag":
      return items.map((item) => item.id === action.id
        ? { ...item, tags: item.tags.filter((tag) => tag !== action.tag) } : item);
  }
}

// 두 앱 모두 저장 순서를 지키고 실패한 작업만 대기 목록에서 뺀다.
// 저장 형식과 성공한 변경을 목록에 반영하는 방법은 앱별로 다르다.
export function enqueueEdit<Op>(
  queue: { current: Promise<void> },
  setPending: (update: (current: Op[]) => Op[]) => void,
  op: Op,
  save: (op: Op) => Promise<unknown>,
  commit: (op: Op) => void,
  onError: (message: string) => void,
) {
  setPending((current) => [...current, op]);
  queue.current = queue.current.then(async () => {
    try {
      await save(op);
    } catch (error) {
      onError(String(error));
      return;
    } finally {
      setPending((current) => current.filter((entry) => entry !== op));
    }
    commit(op);
  });
}

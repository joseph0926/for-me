// 보관함을 불러오고, 폴더가 바뀌면 다시 불러오며, 편집은 화면에 먼저 반영한 뒤 저장한다.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { applyMeta, loadLibrary, onLibraryChanged, onPalettes, setRootHidden, type MetaOp } from "./api";
import { libraryReducer, type EditAction, type MediaItem } from "./library";

export type LoadState = "loading" | "ready" | "failed";

// onError는 렌더마다 바뀌지 않는 함수여야 한다(불러오기와 이벤트 구독이 그 함수에 묶인다).
export function useLibrary(onError: (message: string) => void) {
  const [savedItems, dispatch] = useReducer(libraryReducer, [] as MediaItem[]);
  const [pending, setPending] = useState<MetaOp[]>([]);
  const items = useMemo(() => pending.reduce(libraryReducer, savedItems), [pending, savedItems]);
  const writes = useRef(Promise.resolve());
  const [roots, setRoots] = useState<string[]>([]);
  const [hiddenRoots, setHiddenRoots] = useState<string[]>([]);
  const [palettes, setPalettes] = useState<Record<string, string[]>>({});
  const [loadState, setLoadState] = useState<LoadState>("loading");
  // 불러오기가 겹치면 마지막에 시작한 것의 결과만 쓴다.
  const latestLoad = useRef(0);
  const savedDuringLoad = useRef<MetaOp[] | null>(null);
  // 폴더가 바뀔 때마다 다시 불러오므로, 같은 경고(예: 읽지 못한 파일)는 처음 한 번만 알린다.
  const shownWarnings = useRef(new Set<string>());

  const reload = useCallback(async () => {
    const ticket = ++latestLoad.current;
    const edits: MetaOp[] = [];
    savedDuringLoad.current = edits;
    try {
      const library = await loadLibrary();
      if (ticket !== latestLoad.current) return;
      dispatch({ type: "load", items: edits.reduce(libraryReducer, library.items) });
      setRoots(library.roots);
      setHiddenRoots(library.hiddenRoots);
      setPalettes((current) => ({ ...current, ...library.palettes }));
      setLoadState("ready");
      for (const warning of library.warnings) {
        if (!shownWarnings.current.has(warning)) onError(warning);
      }
      shownWarnings.current = new Set(library.warnings);
    } catch (error) {
      if (ticket !== latestLoad.current) return;
      setLoadState((state) => (state === "loading" ? "failed" : state));
      onError(`보관함을 불러오지 못했습니다: ${String(error)}`);
    } finally {
      if (ticket === latestLoad.current) savedDuringLoad.current = null;
    }
  }, [onError]);

  useEffect(() => {
    void reload();
    const unlistenChanged = onLibraryChanged(() => void reload());
    const unlistenPalettes = onPalettes((updates) =>
      setPalettes((current) => {
        const next = { ...current };
        for (const update of updates) next[update.id] = update.palette;
        return next;
      }),
    );
    return () => {
      void unlistenChanged.then((unlisten) => unlisten());
      void unlistenPalettes.then((unlisten) => unlisten());
    };
  }, [reload]);

  // pool은 즐겨찾기 뒤집기를 판단할 목록이다. 보관함 밖에서 연 파일처럼 보관함에 없는 항목을 바꿀 때 넘긴다.
  const edit = (action: EditAction, pool: MediaItem[] = items, onSaved?: (op: MetaOp) => void) => {
    let op: MetaOp;
    if (action.type === "toggleFavorite") {
      // 여러 장 중 하나라도 즐겨찾기가 아니면 모두 즐겨찾기로, 모두 즐겨찾기면 모두 뺀다.
      const ids = new Set(action.ids);
      const favorite = pool.some((item) => ids.has(item.id) && !item.favorite);
      op = { type: "patch", ids: action.ids, patch: { favorite } };
    } else {
      op = action;
    }
    setPending((current) => [...current, op]);
    // 입력 순서로 저장하고, 실패한 편집만 화면에서 거둔다.
    writes.current = writes.current.then(async () => {
      try {
        await applyMeta(op);
      } catch (error) {
        onError(`저장하지 못했습니다: ${String(error)}`);
        return;
      } finally {
        setPending((current) => current.filter((entry) => entry !== op));
      }
      savedDuringLoad.current?.push(op);
      dispatch(op);
      onSaved?.(op);
    });
  };

  const removeItems = (ids: string[]) => dispatch({ type: "deleteForever", ids });

  // 화면에 먼저 반영하고 저장한다. 저장하지 못하면 파일에 남은 상태를 다시 읽어 맞춘다.
  const setHidden = async (root: string, hidden: boolean) => {
    setHiddenRoots((current) => [...current.filter((entry) => entry !== root), ...(hidden ? [root] : [])]);
    try {
      await setRootHidden(root, hidden);
    } catch (error) {
      onError(`숨김을 저장하지 못했습니다: ${String(error)}`);
      await reload();
    }
  };

  return { items, pending, roots, hiddenRoots, palettes, loadState, reload, edit, removeItems, setHidden };
}

// 보관함 화면들이 함께 쓰는 동작. App이 만들고 각 화면이 받아 쓴다.
import { createContext, useContext, useEffect, useEffectEvent, useState } from "react";

import type { Blocked, BlockReason, Video } from "./api";
import type { MenuItem } from "./components/Menu";

export interface LibraryActions {
  play: (path: string, fromStart?: boolean) => void;
  showDetail: (path: string) => void;
  reveal: (path: string) => void;
  openMenu: (at: { x: number; y: number }, items: MenuItem[]) => void;
  removeRecords: (videos: Video[]) => Promise<void>;
  // 옮길 수 없는 파일이 섞이면 아무것도 옮기지 않고 그 목록을 돌려준다.
  trash: (videos: Video[]) => Promise<Blocked[]>;
  notify: (message: string) => void;
}

export const LibraryContext = createContext<LibraryActions | null>(null);

export function useLibrary(): LibraryActions {
  const actions = useContext(LibraryContext);
  if (!actions) throw new Error("LibraryContext가 없습니다");
  return actions;
}

export const reasonText: Record<BlockReason, string> = {
  missing: "파일을 찾을 수 없어요",
  changed: "파일이 바뀌었어요. 목록을 새로 고친 뒤 다시 골라 주세요",
  noRecycleBin: "휴지통이 없는 드라이브에 있어요",
  tooLarge: "휴지통보다 큰 파일이에요",
  failed: "다른 앱이 쓰고 있거나 권한이 없어요",
};

// 읽어 둔 화면은 돌아올 때 바로 보이고 뒤에서 새로 읽는다. 돌아온 자리가 흔들리지 않게 한다.
const cache = new Map<string, unknown>();

export function useLoaded<T>(key: string, version: number, load: () => Promise<T>): { data: T | undefined; error: string | null } {
  const [, redraw] = useState(0);
  const [failure, setFailure] = useState<{ key: string; error: string } | null>(null);
  const run = useEffectEvent(load);
  useEffect(() => {
    let current = true;
    run().then(
      (data) => {
        cache.set(key, data);
        if (!current) return;
        setFailure(null);
        redraw((count) => count + 1);
      },
      (error) => {
        cache.delete(key);
        if (current) setFailure({ key, error: String(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [key, version]);
  const error = failure?.key === key ? failure.error : null;
  return { data: error ? undefined : (cache.get(key) as T | undefined), error };
}

// 화면마다 마지막 스크롤 위치와 초점이 있던 영상을 기억한다.
const places = new Map<string, { top: number; path: string | null }>();

export function rememberPlace(key: string, top: number, path: string | null) {
  places.set(key, { top, path: path ?? places.get(key)?.path ?? null });
}

export const placeOf = (key: string) => places.get(key);
export const forgetPlace = (key: string) => places.delete(key);

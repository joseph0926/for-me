import { useSyncExternalStore } from "react";

import { posts, type NewsletterId } from "./data";

// 서버 없이 메모리에만 둔다. 새로 고침하면 처음 상태로 돌아간다.
type State = {
  liked: Set<string>;
  subscribed: { email: string; lists: NewsletterId[] } | null;
  toast: { id: number; text: string } | null;
};

let state: State = { liked: new Set(), subscribed: null, toast: null };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore() {
  return useSyncExternalStore(subscribe, () => state);
}

export function likeCount(id: string, liked: Set<string>) {
  const base = posts.find((p) => p.id === id)?.likes ?? 0;
  return base + (liked.has(id) ? 1 : 0);
}

export function toggleLike(id: string) {
  const liked = new Set(state.liked);
  if (liked.has(id)) liked.delete(id);
  else liked.add(id);
  set({ liked });
}

export function saveSubscription(email: string, lists: NewsletterId[]) {
  set({ subscribed: { email, lists } });
}

export function cancelSubscription() {
  set({ subscribed: null });
}

let toastTimer = 0;
export function showToast(text: string) {
  window.clearTimeout(toastTimer);
  set({ toast: { id: Date.now(), text } });
  toastTimer = window.setTimeout(() => set({ toast: null }), 2200);
}

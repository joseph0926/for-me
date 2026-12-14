// 원본 목록에서 다시 확인한 파일만 키로 쓴다. 저장이 막혀도 앱은 원본으로 동작한다.
export interface VideoInfo {
  width: number;
  height: number;
  duration: number;
}

type Stores = { covers: string; colors: string[]; videos: VideoInfo };
const stores = ["covers", "colors", "videos"] as const;
const maxCovers = 1024;
const maxLength = 256 * 1024;
let database: Promise<IDBDatabase | null> | undefined;
let library = new Set<string>();
const covers = new Set<string>();

function open() {
  return database ??= new Promise<IDBDatabase | null>((resolve) => {
    const request = indexedDB.open("stillfold-media-1", 1);
    request.onupgradeneeded = () => {
      for (const name of stores) request.result.createObjectStore(name);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => resolve(null);
  }).catch(() => null);
}

export async function retainMedia(sources: Set<string>) {
  library = sources;
  try {
    const db = await open();
    if (!db || library !== sources) return;
    for (const name of stores) {
      const store = db.transaction(name, "readwrite").objectStore(name);
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        if (library !== sources) return;
        if (name === "covers") covers.clear();
        for (const key of keys.result) {
          if (typeof key !== "string" || !sources.has(key)) store.delete(key);
          else if (name === "covers") covers.add(key);
        }
      };
    }
  } catch { /* 저장 공간을 사용할 수 없다. */ }
}

export async function cached<K extends keyof Stores>(name: K, source: string): Promise<Stores[K] | undefined> {
  try {
    const db = await open();
    if (!db) return;
    return await new Promise<Stores[K] | undefined>((resolve) => {
      const request = db.transaction(name).objectStore(name).get(source);
      request.onsuccess = () => {
        const value = request.result;
        if (name === "covers" && (typeof value !== "string" || !/^data:image\/(jpeg|webp|png);base64,/.test(value) || value.length > maxLength)) return resolve(undefined);
        if (name === "videos" && !(value?.width > 0 && value?.height > 0 && Number.isFinite(value.duration))) return resolve(undefined);
        if (name === "colors" && !(Array.isArray(value) && value.every((hex) => /^#[0-9a-f]{6}$/i.test(hex)))) return resolve(undefined);
        resolve(value);
      };
      request.onerror = () => resolve(undefined);
    });
  } catch { return; }
}

export async function saveCached<K extends keyof Stores>(name: K, source: string, value: Stores[K]) {
  try {
    const db = await open();
    if (!db || !library.has(source)) return;
    const store = db.transaction(name, "readwrite").objectStore(name);
    if (name === "covers") {
      if (typeof value !== "string" || value.length > maxLength) return;
      covers.delete(source);
      covers.add(source);
      for (const key of covers) {
        if (covers.size <= maxCovers) break;
        store.delete(key);
        covers.delete(key);
      }
    }
    store.put(value, source);
  } catch { /* 다음 실행에서 원본으로 다시 만든다. */ }
}

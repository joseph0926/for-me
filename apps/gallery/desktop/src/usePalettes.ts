import { useEffect, useRef, useState } from "react";

import type { MediaItem } from "./library";
import { cached, saveCached } from "./mediaCache";
import { extractPalette } from "./palette";

// 보관함을 다시 읽을 때만 작업을 교체한다. 별점이나 동영상 크기 변경은 색에 영향을 주지 않는다.
export function usePalettes(items: MediaItem[], paused: boolean): Record<string, string[]> {
  const [palettes, setPalettes] = useState<Record<string, string[]>>({});
  const read = useRef(new Map<string, string[]>());

  useEffect(() => {
    if (paused) return;
    let cancelled = false;
    const sources = new Set(items.map((item) => item.src));
    for (const src of read.current.keys()) if (!sources.has(src)) read.current.delete(src);
    const colors: Record<string, string[]> = {};
    const queue: MediaItem[] = [];
    for (const item of items) {
      const value = read.current.get(item.src);
      if (value) colors[item.id] = value;
      else if (item.kind !== "video") queue.push(item);
    }
    setPalettes({ ...colors });
    const timer = window.setTimeout(async () => {
      let lastUpdate = performance.now();
      for (let i = 0; i < queue.length; i++) {
        const { src, id } = queue[i];
        let palette = await cached("colors", src);
        if (cancelled) return;
        if (!palette) {
          const cover = await cached("covers", src);
          if (cancelled) return;
          palette = await extractPalette(cover ?? src).catch(() => []);
          if (palette.length) void saveCached("colors", src, palette);
        }
        if (cancelled) return;
        read.current.set(src, palette);
        colors[id] = palette;
        if (i === 0 || i === queue.length - 1 || performance.now() - lastUpdate >= 250) {
          setPalettes({ ...colors });
          lastUpdate = performance.now();
        }
      }
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [items, paused]);

  return palettes;
}

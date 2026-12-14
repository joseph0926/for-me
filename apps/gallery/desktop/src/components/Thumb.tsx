import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { MediaItem } from "../library";
import { findPreview, rememberPreview } from "../photoPreviews";
import { cached as readCached, saveCached } from "../mediaCache";
import { requestCover } from "../videoCovers";

// 원본을 칸마다 동시에 해독하면 크게 보기를 여는 동안에도 수십 장이 메모리에 남는다.
const waiting = new Set<() => Promise<void>>();
let decoding = 0;
function advancePhotos() {
  for (const load of waiting) {
    if (decoding >= 2) break;
    waiting.delete(load);
    decoding++;
    void load().finally(() => {
      decoding--;
      requestAnimationFrame(advancePhotos);
    });
  }
}

interface ThumbProps {
  item: MediaItem;
  className?: string;
  eager?: boolean;
}

export function Thumb({ item, className, eager = false }: ThumbProps) {
  if (item.kind === "video") {
    return <VideoThumb key={item.src} source={item.src} className={className} />;
  }
  if (!item.stillPreview) {
    return <img src={item.src} alt="" crossOrigin="anonymous" loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className={className} />;
  }
  return <PhotoThumb source={item.src} className={className} eager={eager} />;
}

function VideoThumb({ source, className }: { source: string; className?: string }) {
  const [cover, setCover] = useState<string | null>();
  useEffect(() => requestCover(source, setCover), [source]);
  if (cover === undefined) return null;
  if (cover === null) return <video src={source + "#t=0.1"} preload="metadata" muted playsInline tabIndex={-1} className={className} />;
  return <img src={cover} className={className} alt="" draggable={false} onError={() => setCover(null)} />;
}

function PhotoThumb({ source, className, eager }: { source: string; className?: string; eager: boolean }) {
  const host = useRef<HTMLSpanElement>(null);
  const displayed = useRef<{ source: string; image: HTMLImageElement } | null>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    if (displayed.current?.source === source && displayed.current.image === element.firstChild) return;
    displayed.current = null;
    let active = true;
    let queued: (() => Promise<void>) | undefined;
    let observer: IntersectionObserver | undefined;
    const mediaClass = "block size-full [object-fit:inherit]";
    const cached = findPreview(source);

    const showSmallCopy = (url: string, fallback?: () => void) => {
      const copy = new Image();
      copy.alt = "";
      copy.draggable = false;
      copy.className = mediaClass;
      copy.src = url;
      void copy.decode().then(() => {
        if (active) {
          if (fallback) rememberPreview(source, copy, url);
          element.replaceChildren(copy);
          displayed.current = { source, image: copy };
        }
      }, () => { if (active) fallback?.(); });
    };

    const context = cached && document.createElement("canvas").getContext("2d");
    if (cached && context) {
      // 새 칸을 붙인 첫 프레임에도 작은 사본의 픽셀을 바로 그린다.
      const canvas = context.canvas;
      canvas.width = cached.pixels.width;
      canvas.height = cached.pixels.height;
      canvas.className = mediaClass;
      context.drawImage(cached.pixels, 0, 0);
      element.replaceChildren(canvas);
      showSmallCopy(cached.url);
    } else {
      element.replaceChildren();
      const loadOriginal = async () => {
        if (!active) return;
        const existing = findPreview(source);
        if (existing) return showSmallCopy(existing.url);
        const original = new Image();
        original.alt = "";
        original.decoding = "async";
        original.crossOrigin = "anonymous";
        original.draggable = false;
        original.className = mediaClass;
        original.src = source;
        element.replaceChildren(original);
        try {
          await original.decode();
        } catch {
          return;
        }
        if (!active) return;
        const preview = rememberPreview(source, original);
        if (!preview) return;
        void saveCached("covers", source, preview.url);
        showSmallCopy(preview.url);
      };
      const enqueue = () => {
        queued = loadOriginal;
        waiting.add(loadOriginal);
        advancePhotos();
      };
      const request = () => {
        void readCached("covers", source).then((url) => {
          if (!active) return;
          if (url) showSmallCopy(url, enqueue);
          else enqueue();
        });
      };
      if (eager) request();
      else {
        observer = new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting || !active) return;
          observer?.disconnect();
          request();
        }, { rootMargin: "120px" });
        observer.observe(element);
      }
    }
    return () => {
      active = false;
      observer?.disconnect();
      if (queued) waiting.delete(queued);
    };
  }, [source, eager]);
  return <span ref={host} data-photo-thumb="" className={`block ${className ?? ""}`} />;
}

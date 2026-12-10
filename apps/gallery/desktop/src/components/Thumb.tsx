import { useLayoutEffect, useRef } from "react";

import type { MediaItem } from "../library";
import { findPreview, rememberPreview } from "../photoPreviews";

interface ThumbProps {
  item: MediaItem;
  className?: string;
  eager?: boolean;
}

export function Thumb({ item, className, eager = false }: ThumbProps) {
  if (item.kind === "video") {
    return <video src={`${item.src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} className={className} />;
  }
  if (!item.stillPreview) {
    return <img src={item.src} alt="" crossOrigin="anonymous" loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className={className} />;
  }
  return <PhotoThumb source={item.src} className={className} eager={eager} />;
}

function PhotoThumb({ source, className, eager }: { source: string; className?: string; eager: boolean }) {
  const host = useRef<HTMLSpanElement>(null);
  const displayed = useRef<{ source: string; picture: HTMLPictureElement } | null>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    if (displayed.current?.source === source && displayed.current.picture === element.firstChild) return;
    displayed.current = null;
    let active = true;
    const mediaClass = "block size-full [object-fit:inherit]";
    const cached = findPreview(source);

    const showSmallCopy = (preview: NonNullable<typeof cached>) => {
      const picture = document.createElement("picture");
      picture.className = mediaClass;
      const candidate = document.createElement("source");
      // 앱을 다시 열 때 쓸 저장 화면에는 원본 주소와 화면 크기의 사본만 담는다.
      candidate.setAttribute("data-lastframe-exclude", "");
      candidate.srcset = preview.url + " 1x";
      const copy = new Image();
      picture.append(candidate, copy);
      copy.alt = "";
      copy.draggable = false;
      copy.className = mediaClass;
      copy.crossOrigin = "anonymous";
      copy.src = source;
      // 저장 화면도 사진을 캡처할 수 있게, 해독이 끝나면 일반 img를 둔다.
      void copy.decode().then(() => {
        if (active) {
          element.replaceChildren(picture);
          displayed.current = { source, picture };
        }
      }, () => {});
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
      showSmallCopy(cached);
    } else {
      const original = new Image();
      original.alt = "";
      original.crossOrigin = "anonymous";
      original.loading = eager ? "eager" : "lazy";
      original.draggable = false;
      original.className = mediaClass;
      original.onload = async () => {
        original.onload = null;
        // WebKit은 파일을 받은 뒤에도 픽셀 해독을 마치기 전에 load를 보낼 수 있다.
        try {
          await original.decode();
        } catch {
          return;
        }
        if (!active) return;
        const preview = rememberPreview(source, original);
        if (preview) showSmallCopy(preview);
      };
      original.src = source;
      element.replaceChildren(original);
    }
    return () => {
      active = false;
    };
  }, [source, eager]);
  return <span ref={host} className={`block ${className ?? ""}`} />;
}

import { useLayoutEffect, useRef } from "react";
import { useImageViewport } from "./useImageViewport";
import { ZoomControls } from "./ZoomControls";
import { StudioHeader } from "./Studio";

type Props = {
  blob: Blob;
  name: string;
  width: number;
  height: number;
  onOpen: () => void;
};

export function GifViewer({ blob, name, width, height, onOpen }: Props) {
  const viewport = useImageViewport({ width, height }, true);
  const player = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const url = URL.createObjectURL(blob);
    player.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  return (
    <section className="studio view-studio" aria-label="GIF 보기">
      <StudioHeader name={name} onOpen={onOpen} />
      <div className="matte"><div className="workspace" ref={viewport.workspace} data-draggable={viewport.zoom > 1}>
        <img className="gif-player" ref={player} alt={name} draggable={false} style={{ left: viewport.left, top: viewport.top, width: viewport.width, height: viewport.height }} />
      </div></div>
      <footer className="studio-status">
        <span className="status-file">{name}</span>
        <span>GIF 보기</span>
        <span className="dimensions">{width} × {height} px</span>
        <ZoomControls viewport={viewport} />
      </footer>
    </section>
  );
}

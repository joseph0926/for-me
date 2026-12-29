import { motion } from "motion/react";
import { useState } from "react";

import { thumbUrl, type Video } from "../api";
import { clock, dayName, watched } from "../format";
import { useLibrary } from "../library";
import { IconButton } from "./Button";
import { CheckIcon, FilmIcon, InfoIcon } from "./Icons";
import { easeOut, type MenuItem } from "./Menu";

export function Thumb({ video, large = false }: { video: Video; large?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = thumbUrl(video);
  const ratio = watched(video);
  return (
    <span className="relative block aspect-video w-full overflow-hidden rounded-[4px] bg-raised">
      <span className="absolute inset-0 grid place-items-center text-outline">
        <FilmIcon size={large ? 32 : 22} />
      </span>
      {url && failed !== url && (
        <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(url)} className="absolute inset-0 size-full object-cover" />
      )}
      {video.durationMs > 0 && (
        <span className="absolute right-1.5 bottom-1.5 rounded-[3px] bg-black/70 px-1 text-[11px] leading-[17px] text-white tabular-nums">
          {clock(video.durationMs)}
        </span>
      )}
      {ratio > 0 && (
        <span className="absolute inset-x-0 bottom-0 h-[3px] bg-white/25">
          <span className="block h-full bg-ink" style={{ width: `${ratio * 100}%` }} />
        </span>
      )}
    </span>
  );
}

// 검색어와 맞은 글자는 굵기로만 드러낸다.
function Marked({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return text;
  const end = at + query.length;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-[800] text-ink">{text.slice(at, end)}</mark>
      {text.slice(end)}
    </>
  );
}

function subline(video: Video): string {
  if (!video.file) return "파일을 찾을 수 없어요";
  const parts: string[] = [];
  if (video.positionMs > 0) parts.push(video.durationMs > 0 ? `${clock(video.positionMs)} / ${clock(video.durationMs)}` : clock(video.positionMs));
  if (video.playedAtMs) parts.push(dayName(video.playedAtMs));
  return parts.join("   ");
}

export function videoMenu(video: Video, actions: ReturnType<typeof useLibrary>): MenuItem[] {
  const items: MenuItem[] = [];
  if (video.file) {
    items.push({ label: video.positionMs > 0 ? "이어서 재생" : "재생", onSelect: () => actions.play(video.path) });
    if (video.positionMs > 0) items.push({ label: "처음부터 재생", onSelect: () => actions.play(video.path, true) });
    items.push({ label: "영상 정보", onSelect: () => actions.showDetail(video.path) });
    items.push({ label: "탐색기에서 보기", onSelect: () => actions.reveal(video.path) });
  }
  if (video.playedAtMs) items.push({ label: "기록만 지우기", onSelect: () => void actions.removeRecords([video]) });
  return items;
}

interface VideoRowProps {
  video: Video;
  query: string;
  selected: boolean | null; // null이면 고르는 중이 아니다.
  onToggle: () => void;
}

export function VideoRow({ video, query, selected, onToggle }: VideoRowProps) {
  const actions = useLibrary();
  const choosing = selected !== null;
  const missing = !video.file;
  const line = subline(video);
  return (
    <motion.li
      exit={{ opacity: 0, height: 0, transition: { opacity: { duration: 0.16 }, height: { duration: 0.22, delay: 0.16, ease: easeOut } } }}
      className="offscreen-row group relative flex items-center overflow-hidden rounded-md hover:bg-hover"
      onContextMenu={(event) => {
        event.preventDefault();
        if (!choosing) actions.openMenu({ x: event.clientX, y: event.clientY }, videoMenu(video, actions));
      }}
    >
      <button
        type="button"
        data-path={video.path}
        role={choosing ? "checkbox" : undefined}
        aria-checked={choosing ? selected : undefined}
        onClick={() => (choosing ? onToggle() : actions.play(video.path))}
        className="flex min-w-0 flex-1 items-center gap-4 rounded-md px-3 py-[11px] text-left focus-visible:outline-offset-[-2px]"
      >
        {choosing && (
          <span className={`grid size-5 shrink-0 place-items-center rounded-[4px] border ${selected ? "border-ink bg-ink text-(--on-ink)" : "border-outline"}`}>
            {selected && <CheckIcon size={14} />}
          </span>
        )}
        <span className={`w-32 shrink-0 ${missing ? "opacity-45" : ""}`}>
          <Thumb video={video} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`line-clamp-2 font-semibold [overflow-wrap:anywhere] ${missing ? "text-muted" : ""}`}>
            <Marked text={video.title} query={query} />
          </span>
          {line && <span className={`block text-[13px] whitespace-pre tabular-nums ${missing ? "text-error" : "text-muted"}`}>{line}</span>}
        </span>
      </button>
      {!choosing && (
        <span className="absolute right-3 rounded-md bg-surface opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
          <IconButton label="영상 정보" tipAlign="right" onClick={() => actions.showDetail(video.path)}>
            <InfoIcon />
          </IconButton>
        </span>
      )}
    </motion.li>
  );
}

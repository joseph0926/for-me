// 홈과 폴더가 함께 쓰는 목록: 검색, 여러 편 고르기, 아래 막대.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { Blocked, Video } from "../api";
import { samePath } from "../format";
import { forgetPlace, placeOf, reasonText, rememberPlace, useLibrary } from "../library";
import { Button, IconButton } from "./Button";
import { CloseIcon, SearchIcon, TrashIcon } from "./Icons";
import { easeOut } from "./Menu";
import { VideoRow } from "./VideoRow";

const searchDelayMs = 250;

interface VideoListProps {
  // 스크롤과 초점을 되살릴 때 쓰는 이름.
  place: string;
  title: ReactNode;
  actions?: ReactNode;
  // 검색하거나 고르는 동안에는 목록만 남긴다.
  above?: ReactNode;
  heading?: string;
  videos: Video[];
  // above에 이미 크게 보인 영상. 검색하거나 고를 때는 목록에 넣는다.
  featured?: string;
  empty: ReactNode;
}

export function VideoList({ place, title, actions, above, heading, videos, featured, empty }: VideoListProps) {
  const library = useLibrary();
  const scroller = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<Set<string> | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(typed.trim()), typed ? searchDelayMs : 0);
    return () => window.clearTimeout(timer);
  }, [typed]);

  // 상세나 다른 폴더에서 돌아오면 보던 자리와 줄로 돌아간다. 줄이 사라지기 전에 읽어야 해서 layout effect를 쓴다.
  useLayoutEffect(() => {
    const element = scroller.current;
    const saved = placeOf(place);
    if (!element) return;
    if (saved) {
      element.scrollTop = saved.top;
      if (saved.path) element.querySelector<HTMLElement>(`[data-path="${CSS.escape(saved.path)}"]`)?.focus({ preventScroll: true });
      forgetPlace(place);
    }
    return () => {
      const focused = document.activeElement?.closest("li")?.querySelector<HTMLElement>("[data-path]")?.dataset.path;
      rememberPlace(place, element.scrollTop, focused ?? null);
    };
  }, [place]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey && event.key.toLowerCase() === "f") || event.key === "F3") {
        event.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const matched = query ? videos.filter((video) => video.title.toLowerCase().includes(query.toLowerCase())) : videos;
  const browsing = !query && !chosen;
  const shown = browsing && featured ? matched.filter((video) => !samePath(video.path, featured)) : matched;
  const picked = chosen ? videos.filter((video) => chosen.has(video.path)) : [];
  const toggle = (path: string) => {
    const next = new Set(chosen);
    if (!next.delete(path)) next.add(path);
    setChosen(next);
  };

  return (
    <div
      className="flex h-full min-w-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key === "Escape" && chosen) setChosen(null);
      }}
    >
      <header className="flex min-h-[72px] items-center gap-2 px-8 pt-4 pb-3">
        <div className="min-w-0 flex-1">{title}</div>
        {videos.length > 0 && (
          <label className="relative flex h-9 w-56 min-w-28 items-center rounded-md bg-raised">
            <SearchIcon size={16} className="absolute left-2.5 text-muted" />
            <input
              ref={search}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.stopPropagation();
                if (typed) setTyped("");
                else event.currentTarget.blur();
              }}
              aria-label="제목 검색"
              placeholder="제목 검색"
              spellCheck={false}
              className="h-full w-full min-w-0 rounded-md bg-transparent pr-16 pl-8 text-[14px] placeholder:text-muted"
            />
            {typed && (
              <span className="absolute right-0 flex items-center text-[13px] text-muted tabular-nums">
                {query && `${matched.length}/${videos.length}`}
                <IconButton label="검색어 지우기" tipAlign="right" onClick={() => setTyped("")}>
                  <CloseIcon size={14} />
                </IconButton>
              </span>
            )}
          </label>
        )}
        {videos.length > 0 && <Button onClick={() => setChosen(chosen ? null : new Set())}>{chosen ? "취소" : "선택"}</Button>}
        {actions}
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-5 pb-24">
        {browsing && above}
        {videos.length === 0 && empty}
        {browsing && heading && shown.length > 0 && <h2 className="px-3 pt-7 pb-1 text-[16px] font-[650]">{heading}</h2>}
        {query && matched.length === 0 && (
          <div className="flex flex-col items-center gap-4 pt-24 text-muted">
            <p>'{query}'와 맞는 제목이 없어요</p>
            <Button onClick={() => { setTyped(""); search.current?.focus(); }}>검색어 지우기</Button>
          </div>
        )}
        <ul className="max-w-[1080px]">
          {/* 검색으로 걸러진 줄은 지울 때의 움직임 없이 바로 바꾼다. */}
          <AnimatePresence key={query} initial={false}>
            {shown.map((video) => (
              <VideoRow
                key={video.path}
                video={video}
                query={query}
                selected={chosen ? chosen.has(video.path) : null}
                onToggle={() => toggle(video.path)}
              />
            ))}
          </AnimatePresence>
        </ul>
      </div>
      <AnimatePresence>
        {chosen && (
          <SelectionBar
            videos={picked}
            allPicked={matched.length > 0 && matched.every((video) => chosen.has(video.path))}
            onAll={(all) => setChosen(new Set(all ? matched.map((video) => video.path) : []))}
            onTrash={() => library.trash(picked)}
            onRecords={async () => {
              await library.removeRecords(picked.filter((video) => video.playedAtMs));
              setChosen(null);
            }}
            onDone={() => setChosen(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

interface SelectionBarProps {
  videos: Video[];
  allPicked: boolean;
  onAll: (all: boolean) => void;
  onTrash: () => Promise<Blocked[]>;
  onRecords: () => void;
  onDone: () => void;
}

function SelectionBar({ videos, allPicked, onAll, onTrash, onRecords, onDone }: SelectionBarProps) {
  const [blocked, setBlocked] = useState<Blocked[]>([]);
  const [busy, setBusy] = useState(false);
  // 고른 것 가운데 아직 막힌 것만 본다. 선택을 고치면 다시 누를 수 있다.
  const stopped = videos.flatMap((video) => {
    const reason = video.file ? blocked.find((item) => item.path === video.path)?.reason : "missing";
    return reason ? [{ title: video.title, reason }] : [];
  });
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.22, ease: easeOut }}
      className="absolute right-6 bottom-6 left-6 z-20 mx-auto flex max-w-[840px] flex-wrap items-center gap-2 rounded-md bg-raised py-2 pr-2 pl-4 shadow-(--shadow)"
    >
      <span className="font-semibold tabular-nums">{videos.length}편</span>
      <button type="button" onClick={() => onAll(!allPicked)} className="pressable h-9 rounded-md px-2.5 text-[14px] text-muted hover:bg-hover hover:text-ink">
        {allPicked ? "전체 해제" : "전체 선택"}
      </button>
      <span role="status" className="min-w-0 flex-1 truncate text-right text-[13px] text-error">
        {stopped.length > 0 && `${stopped[0].title}${stopped.length > 1 ? ` 외 ${stopped.length - 1}편` : ""}: ${reasonText[stopped[0].reason]}`}
      </span>
      <Button className="bg-hover" disabled={!videos.some((video) => video.playedAtMs) || busy} onClick={onRecords}>기록만 지우기</Button>
      <Button
        className="bg-(--danger)! text-white! hover:brightness-100!"
        icon={<TrashIcon size={17} />}
        disabled={videos.length === 0 || stopped.length > 0 || busy}
        onClick={async () => {
          setBusy(true);
          const result = await onTrash();
          setBusy(false);
          setBlocked(result);
          if (result.length === 0) onDone();
        }}
      >
        휴지통으로 보내기
      </Button>
    </motion.div>
  );
}

// 달마다 머리글로 묶은 세로 벽돌 격자, 오른쪽 연도 막대와 맨 위로 단추.
// 달 묶음과 연도 막대는 r2, 격자 모양은 tastepin 사진 갤러리 격자의 세로 벽돌이다(2026-11-26 사용자가 행 맞춤 격자를 고집하지 않기로 함).
// 파일이 수천 개여도 가볍도록 묶음 높이는 모두 계산해 두고, 화면 근처의 칸만 그린다.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { attachGentleScroll } from "../imageGestures";
import type { GridStart } from "../launchRoute";
import { Thumb } from "./Thumb";
import { formatDuration } from "../format";
import { masonry, type Placed } from "../layout";
import { countByKind, kindSummary, type Group, type MediaItem } from "../library";
import { ArrowUpIcon, CheckIcon, HeartIcon, VideoBadgeIcon } from "./Icons";
import { colorTagHex } from "./colorTags";

export interface SelectMods {
  toggle: boolean;
  range: boolean;
}

interface GridProps {
  groups: Group[];
  // 썸네일 크기 막대의 값. 바라는 열 폭이다.
  columnWidth: number;
  selected: Set<string>;
  focusId: string | null;
  empty: ReactNode;
  onSelect: (id: string, mods: SelectMods) => void;
  onClearSelection: () => void;
  onOpen: (id: string) => void;
  onContextMenu: (id: string, x: number, y: number) => void;
  // 첫 화면 판단(launchRoute)에 그린 범위를 알린다. "모든 항목" 탭의 격자만 받는다.
  startRef?: RefObject<GridStart>;
}

// 칸 사이와 묶음 사이 여백은 tastepin 사진 갤러리 격자(6px)와 화면 전체 묶음 간격(28px) 값이다.
const gap = 6;
// 스크롤 영역 위 여백(pt-2), 날짜 머리글 높이(h-10), 묶음 아래 여백(pb-7). 아래 클래스와 같아야 한다.
const paddingTop = 8;
const headerHeight = 40;
const groupGap = 28;
// 화면 위아래로 이만큼 더 그려 빠르게 스크롤해도 빈칸이 덜 보이게 한다. 방향키 위아래 이동도 이 안의 칸을 찾는다.
const overscan = 800;

interface GroupLayout {
  group: Group;
  cells: Placed<MediaItem>[];
  // 스크롤 내용 맨 위에서 칸 묶음 시작까지의 거리와 칸 묶음 높이.
  cellsTop: number;
  cellsHeight: number;
}

type Viewport = { top: number; height: number };

// 묶음 안 칸의 y 기준으로, 화면과 위아래 overscan 안에 들어 그리는 범위
function renderedRange(layout: GroupLayout, viewport: Viewport) {
  return { from: viewport.top - overscan - layout.cellsTop, to: viewport.top + viewport.height + overscan - layout.cellsTop };
}

function isRendered(cell: Placed<MediaItem>, range: { from: number; to: number }): boolean {
  return !(cell.y + cell.height < range.from || cell.y > range.to);
}

function layoutGroups(groups: Group[], width: number, columnWidth: number): GroupLayout[] {
  let top = paddingTop;
  return groups.map((group) => {
    const placed = masonry(group.items, width, columnWidth, gap);
    const cellsTop = top + (group.label ? headerHeight : 0);
    top = cellsTop + placed.height + groupGap;
    return { group, cells: placed.cells, cellsTop, cellsHeight: placed.height };
  });
}

export function Grid({ groups, columnWidth, selected, focusId, empty, onSelect, onClearSelection, onOpen, onContextMenu, startRef }: GridProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [scrolledYear, setScrolledYear] = useState<string | null>(null);
  const [showTop, setShowTop] = useState(false);
  const [viewport, setViewport] = useState<Viewport>({ top: 0, height: 0 });

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // ResizeObserver의 첫 알림을 기다리지 않고 첫 화면부터 격자를 그린다.
    const style = getComputedStyle(element);
    setWidth(element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    setViewport({ top: element.scrollTop, height: element.clientHeight });
    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width);
      setViewport({ top: element.scrollTop, height: element.clientHeight });
    });
    observer.observe(element);
    const detachScroll = attachGentleScroll(element, "y");
    return () => {
      detachScroll();
      observer.disconnect();
    };
  }, []);

  const years = [...new Set(groups.map((group) => group.year).filter((year): year is string => year !== null))];
  const currentYear = scrolledYear && years.includes(scrolledYear) ? scrolledYear : years[0];

  // 화면 맨 위를 지난 마지막 달 묶음의 연도를 지금 연도로 본다.
  const onScroll = () => {
    const element = scroller.current;
    if (!element) return;
    setViewport({ top: element.scrollTop, height: element.clientHeight });
    setShowTop(element.scrollTop > 600);
    const top = element.getBoundingClientRect().top;
    let found: string | null = null;
    for (const section of element.querySelectorAll<HTMLElement>("[data-group-year]")) {
      if (section.getBoundingClientRect().top - top <= 8) found = section.dataset.groupYear ?? found;
    }
    setScrolledYear(found);
  };

  const jumpToYear = (year: string) => {
    const element = scroller.current;
    const section = element?.querySelector<HTMLElement>(`[data-group-year="${year}"]`);
    if (!element || !section) return;
    const delta = section.getBoundingClientRect().top - element.getBoundingClientRect().top;
    element.scrollTo({ top: element.scrollTop + delta - 4, behavior: "smooth" });
  };

  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  // 좁은 화면에서는 연도 막대를 빼고 격자에 너비를 모두 준다.
  const showRail = years.length > 1 && total > 0 && width >= 560;
  const contentWidth = Math.max(0, width - (showRail ? 44 : 0));
  // 썸네일 크기 막대의 값을 바라는 열 폭으로 쓴다. 좁은 창에서도 두 열은 남는다(masonry).
  const layouts = useMemo(() => layoutGroups(groups, contentWidth, columnWidth), [groups, contentWidth, columnWidth]);

  // 키보드로 옮긴 초점이 화면 밖이면 그 칸이 보이도록 스크롤한다. 화면 밖 칸은 그려져 있지 않아 배치 계산으로 찾는다.
  // 배치가 바뀔 때마다 다시 맞추면 사용자가 스크롤한 자리를 빼앗으므로, 초점이 바뀔 때만 마지막 배치를 읽는다.
  const latestLayouts = useRef(layouts);
  useEffect(() => {
    latestLayouts.current = layouts;
  });
  useEffect(() => {
    const element = scroller.current;
    if (!focusId || !element) return;
    for (const layout of latestLayouts.current) {
      const cell = layout.cells.find((candidate) => candidate.item.id === focusId);
      if (!cell) continue;
      const top = layout.cellsTop + cell.y;
      const bottom = top + cell.height;
      // 붙어 있는 날짜 머리글에 가리지 않게 머리글 높이만큼 더 내린다.
      if (top - headerHeight < element.scrollTop) element.scrollTop = top - headerHeight;
      else if (bottom > element.scrollTop + element.clientHeight) element.scrollTop = bottom - element.clientHeight + gap;
      return;
    }
  }, [focusId]);

  useLayoutEffect(() => {
    if (!startRef) return;
    const firstLayout = layouts[0];
    const firstRow = firstLayout?.cells.filter((cell) => cell.y === 0) ?? [];
    startRef.current = {
      firstRowRendered: !firstLayout || firstRow.every((cell) => isRendered(cell, renderedRange(firstLayout, viewport))),
      topButtonShown: showTop,
      firstYearCurrent: !showRail || currentYear === years[0],
    };
  });

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scroller}
        onScroll={onScroll}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClearSelection();
        }}
        className="h-full overflow-y-auto px-3 pt-2 pb-16 thin-scroll sm:px-5"
      >
        {total === 0 ? (
          <div className="grid h-full place-items-center">{empty}</div>
        ) : (
          layouts.map((layout) => (
            <section key={layout.group.key} data-group-year={layout.group.year ?? undefined} className="pb-7" style={{ width: contentWidth || undefined }}>
              {layout.group.label && <GroupHeader group={layout.group} />}
              <GroupCells
                layout={layout}
                viewport={viewport}
                selected={selected}
                focusId={focusId}
                onSelect={onSelect}
                onOpen={onOpen}
                onContextMenu={onContextMenu}
              />
            </section>
          ))
        )}
      </div>

      {showRail && (
        <nav aria-label="연도로 이동" className="absolute top-3 right-2 bottom-3 flex w-10 flex-col items-end gap-0.5">
          {years.map((year) => (
            <button
              key={year}
              type="button"
              onClick={() => jumpToYear(year)}
              aria-current={year === currentYear ? "true" : undefined}
              className={`flex h-6 items-center gap-1 rounded px-1 text-[13px] tabular-nums ${
                year === currentYear ? "font-[650] text-[var(--ink)]" : "text-[var(--faint)] hover:text-[var(--ink)]"
              }`}
            >
              {year === currentYear && <span className="h-0.5 w-2 rounded-full bg-[var(--accent)]" />}
              {year}
            </button>
          ))}
        </nav>
      )}

      <AnimatePresence>
        {showTop && (
          <motion.button
            type="button"
            aria-label="맨 위로"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            onClick={() => scroller.current?.scrollTo({ top: 0, behavior: "smooth" })}
            className="absolute right-5 bottom-5 grid size-9 place-items-center rounded-full border border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] shadow-[var(--shadow)]"
          >
            <ArrowUpIcon size={17} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function GroupHeader({ group }: { group: Group }) {
  return (
    <h2 className="sticky top-0 z-10 -mx-1 flex h-10 items-center gap-2 bg-[var(--surface)]/92 px-1 backdrop-blur">
      <span className="text-[16px] font-[650] text-[var(--ink)]">{group.label}</span>
      <span className="text-[13px] text-[var(--faint)]">{kindSummary(countByKind(group.items))}</span>
    </h2>
  );
}

interface CellsProps {
  layout: GroupLayout;
  viewport: Viewport;
  selected: Set<string>;
  focusId: string | null;
  onSelect: GridProps["onSelect"];
  onOpen: GridProps["onOpen"];
  onContextMenu: GridProps["onContextMenu"];
}

function GroupCells({ layout, viewport, selected, focusId, onSelect, onOpen, onContextMenu }: CellsProps) {
  const range = renderedRange(layout, viewport);
  return (
    <div className="relative" style={{ height: layout.cellsHeight }}>
      {layout.cells.map((cell) => {
        const { item, x, y, width, height } = cell;
        return !isRendered(cell, range) ? null : (
          <div key={item.id} className="absolute" style={{ left: x, top: y }}>
            <Tile
              item={item}
              width={width}
              height={height}
              selected={selected.has(item.id)}
              focused={focusId === item.id}
              selecting={selected.size > 0}
              onSelect={onSelect}
              onOpen={onOpen}
              onContextMenu={onContextMenu}
            />
          </div>
        );
      })}
    </div>
  );
}

interface TileProps {
  item: MediaItem;
  width: number;
  height: number;
  selected: boolean;
  focused: boolean;
  // 하나라도 고른 동안은 모든 칸에 선택 동그라미를 띄우고, 칸 어디를 눌러도 고르기가 된다.
  selecting: boolean;
  onSelect: GridProps["onSelect"];
  onOpen: GridProps["onOpen"];
  onContextMenu: GridProps["onContextMenu"];
}

function Tile({ item, width, height, selected, focused, selecting, onSelect, onOpen, onContextMenu }: TileProps) {
  return (
    <div
      data-item={item.id}
      role="option"
      aria-selected={selected}
      aria-label={item.name}
      onClick={(event) => {
        // 고른 것이 없으면 눌러서 크게 보고, 고르는 중이거나 Ctrl, Shift를 누르면 고른다(tastepin 여러 장 고르기).
        const withKey = event.ctrlKey || event.metaKey;
        if (!selecting && !withKey && !event.shiftKey) return onOpen(item.id);
        // Shift만 누르면 기준 칸부터 범위를 새로 고르고, 그 밖에는 누른 칸을 더하거나 뺀다.
        onSelect(item.id, { toggle: withKey || !event.shiftKey, range: event.shiftKey });
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu(item.id, event.clientX, event.clientY);
      }}
      className={`group relative shrink-0 overflow-hidden rounded-[3px] bg-[var(--hover)] ${focused ? "z-[1]" : ""}`}
      style={{ width, height }}
    >
      <Thumb item={item} className={`size-full object-cover transition-transform duration-200 ${selected ? "scale-[0.94] rounded-[3px]" : ""}`} />
      {selected && <span className="pointer-events-none absolute inset-0 rounded-[3px] ring-[3px] ring-[var(--accent)] ring-inset" />}
      {focused && !selected && <span className="pointer-events-none absolute inset-0 rounded-[3px] ring-2 ring-[var(--ink)]/60 ring-inset" />}

      <motion.button
        type="button"
        whileTap={{ scale: 0.86 }}
        transition={{ duration: 0.16 }}
        aria-label={selected ? `${item.name} 선택 해제` : `${item.name} 선택`}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(item.id, { toggle: true, range: event.shiftKey });
        }}
        className={`absolute top-1.5 left-1.5 grid size-5 place-items-center rounded-full border transition-opacity ${
          selected
            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)] opacity-100"
            : `border-white/90 bg-black/25 text-transparent ${selecting ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`
        }`}
      >
        <CheckIcon size={13} strokeWidth={2.6} />
      </motion.button>

      {/* 동영상 길이와 GIF 표시는 같은 형식 표시라 왼쪽 아래 한 자리에 같은 모양으로 둔다. */}
      <div className="pointer-events-none absolute right-1.5 bottom-1.5 left-1.5 flex items-center gap-1.5 text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">
        {item.kind === "video" && (
          <span className="flex items-center gap-1 rounded bg-black/45 px-1.5 py-px text-[13px] tabular-nums">
            <VideoBadgeIcon size={13} />
            {/* 길이 정보가 없는 파일은 아이콘만 둔다. */}
            {item.duration !== undefined && item.duration > 0 && formatDuration(item.duration)}
          </span>
        )}
        {item.kind === "gif" && <span className="rounded bg-black/45 px-1.5 py-px text-[13px]">GIF</span>}
        <span className="ml-auto flex items-center gap-1">
          {item.colorTag && <span className="size-2.5 rounded-full ring-1 ring-white/80" style={{ background: colorTagHex[item.colorTag] }} />}
          {item.favorite && <HeartIcon size={14} filled />}
        </span>
      </div>
    </div>
  );
}

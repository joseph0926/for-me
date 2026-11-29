// Stillfold 데스크톱: 오늘의레퍼런스 완성작 담음(2026-11-23-gallery)을 시작점으로 꺼냈다.
// 왼쪽 목록, 가운데 격자, 오른쪽 정보 패널의 3단(r1)에 크게 보기를 겹쳐 띄운다. 항목은 사용자가 고른 폴더의 실제 파일이다.
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { ContextMenu, type MenuState } from "./components/ContextMenu";
import { FilterBar } from "./components/FilterBar";
import { Grid, type SelectMods } from "./components/Grid";
import { ImportIcon, InfoIcon, MenuIcon, SearchIcon, TrashIcon } from "./components/Icons";
import { InfoPanel } from "./components/InfoPanel";
import { SelectionBar } from "./components/SelectionBar";
import { Sheet } from "./components/Sheet";
import { Sidebar } from "./components/Sidebar";
import { maxToasts, Toasts, type Toast } from "./components/Toasts";
import { Viewer } from "./components/Viewer";
import {
  chooseAndAddFolder,
  convertFileSrc,
  deleteForever as deleteFromTrash,
  loadLibrary,
  metaOf,
  moveItems,
  removeFolder,
  renameItem,
  restoreItems,
  saveMeta,
  toItems,
  toScanned,
  trashItems,
  type FolderView,
  type LibraryView,
  type Meta,
  type OpResult,
} from "./backend";
import {
  allTags,
  applyFilters,
  countByKind,
  emptyFilters,
  groupItems,
  itemsInPlace,
  libraryReducer,
  placeLabel,
  kindSummary,
  sortItems,
  type Filters,
  type MediaItem,
  type Place,
  type SortKey,
} from "./library";
import { isNear } from "./palette";
import { usePalettes } from "./usePalettes";

const wideLayout = () => window.innerWidth >= 1100;

export function App() {
  const [items, dispatch] = useReducer(libraryReducer, [] as MediaItem[]);
  const [folderViews, setFolderViews] = useState<FolderView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const palettes = usePalettes(items);
  const [place, setPlace] = useState<Place>({ type: "all" });
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [sort, setSort] = useState<SortKey>("taken");
  const [rowHeight, setRowHeight] = useState(150);
  const [selected, setSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(wideLayout);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const matchesColor = useCallback((item: MediaItem, color: string) => isNear(palettes[item.id] ?? [], color), [palettes]);
  const groups = useMemo(() => {
    const filtered = applyFilters(itemsInPlace(items, place), filters, matchesColor);
    return groupItems(sortItems(filtered, sort), sort);
  }, [items, place, filters, sort, matchesColor]);
  const ordered = groups.flatMap((group) => group.items);
  const orderedIds = ordered.map((item) => item.id);
  const visibleSelection = ordered.filter((item) => selected.includes(item.id));
  const selectedSet = new Set(visibleSelection.map((item) => item.id));
  const viewerIndex = viewerId ? orderedIds.indexOf(viewerId) : -1;
  const counts = countByKind(ordered);
  const placeItems = itemsInPlace(items, place);
  const tags = allTags(items.filter((item) => !item.trashed));

  const showToast = (message: string, undo?: () => void) =>
    setToasts((current) => [...current, { id: Date.now() + Math.random(), message, undo }].slice(-maxToasts));
  const dismissToast = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);


  const folderNames = folderViews.filter((folder) => folder.missing === null).map((folder) => folder.name);
  const placeFolder = place.type === "folder" ? folderViews.find((folder) => folder.name === place.name) : undefined;

  const applyLibrary = (view: LibraryView) => {
    setFolderViews(view.folders);
    dispatch({ type: "replaceAll", items: toItems(view) });
    setLoaded(true);
    if (view.notice) showToast(view.notice);
    if (view.unreadable > 0) showToast(`열 수 없는 파일 ${view.unreadable}개는 빼고 보여 줍니다`);
  };

  useEffect(() => {
    loadLibrary().then(applyLibrary, (error) => showToast(String(error)));
    // 처음 한 번만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addFolder = () =>
    chooseAndAddFolder().then(
      (view) => {
        if (!view) return;
        applyLibrary(view);
        const added = view.folders.at(-1);
        if (added) changePlace({ type: "folder", name: added.name });
      },
      (error) => showToast(String(error)),
    );

  // 즐겨찾기, 태그, 별점, 메모, 색은 원본 경로마다 앱 안에 저장한다. 바뀐 뒤 0.4초 동안 더 바뀌지 않으면 쓴다.
  useEffect(() => {
    if (!loaded) return;
    const timer = window.setTimeout(() => {
      const meta: Record<string, Meta> = {};
      for (const item of items) meta[item.path] = metaOf(item);
      saveMeta(meta).catch((error) => showToast(String(error)));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [items, loaded]);

  // 동영상의 크기와 길이는 재생기로 하나씩 읽는다.
  useEffect(() => {
    const next = items.find((item) => item.kind === "video" && item.width === 0 && !probed.current.has(item.id));
    if (!next) return;
    probed.current.add(next.id);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      dispatch({
        type: "videoInfo",
        id: next.id,
        width: video.videoWidth,
        height: video.videoHeight,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
      });
      video.removeAttribute("src");
    };
    video.onerror = () => dispatch({ type: "videoInfo", id: next.id, width: 1, height: 1, duration: 0 });
    video.src = next.src;
  }, [items]);
  const probed = useRef(new Set<string>());

  // 원본 경로가 바뀐 항목의 고른 상태와 크게 보기를 새 id로 옮긴다.
  const remapIds = (renamed: Map<string, string>) => {
    const swap = (id: string | null) => (id && renamed.has(id) ? renamed.get(id)! : id);
    setSelected((current) => current.map((id) => swap(id)!));
    setAnchor((current) => swap(current));
    setFocusId((current) => swap(current));
    setViewerId((current) => swap(current));
  };

  const reportFailures = (results: OpResult[], verb: string) => {
    const failed = results.filter((result) => result.error);
    if (failed.length > 0) showToast(`${failed.length}개를 ${verb} 못했습니다: ${failed[0].error}`);
    return results.filter((result) => !result.error);
  };

  const changePlace = (next: Place) => {
    setPlace(next);
    setSelected([]);
    setAnchor(null);
    setFocusId(null);
    setSidebarOpen(false);
  };

  const select = (id: string, mods: SelectMods) => {
    setFocusId(id);
    if (mods.range && anchor && orderedIds.includes(anchor)) {
      const [from, to] = [orderedIds.indexOf(anchor), orderedIds.indexOf(id)].sort((a, b) => a - b);
      const span = orderedIds.slice(from, to + 1);
      setSelected(mods.toggle ? [...new Set([...selected, ...span])] : span);
      return;
    }
    setAnchor(id);
    if (mods.toggle) setSelected(selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id]);
    else setSelected([id]);
  };

  const clearSelection = () => {
    setSelected([]);
    setAnchor(null);
  };

  const trash = (ids: string[]) => {
    if (ids.length === 0) return;
    if (viewerId && ids.includes(viewerId)) {
      // 크게 보기에서 지우면 같은 자리의 다음 항목, 마지막이었다면 앞 항목으로 넘어간다.
      const rest = orderedIds.filter((id) => !ids.includes(id));
      const next = rest[Math.min(viewerIndex, rest.length - 1)] ?? null;
      setViewerId(next);
    }
    const targets = items.filter((item) => ids.includes(item.id) && !item.trashed);
    trashItems(targets.map(toScanned)).then(
      (results) => {
        const done = reportFailures(results, "휴지통으로 옮기지");
        dispatch({
          type: "relocate",
          changes: done.map((result) => ({
            id: result.path,
            next: { trashed: true, trashedPath: result.newPath, src: convertFileSrc(result.newPath!) },
          })),
        });
        const moved = done.map((result) => result.path);
        setSelected((current) => current.filter((id) => !moved.includes(id)));
        if (moved.length > 0) showToast(`${moved.length}개를 휴지통으로 옮겼습니다`, () => restore(moved));
      },
      (error) => showToast(String(error)),
    );
  };

  const restore = (ids: string[]) =>
    restoreItems(ids).then(
      (results) => {
        const done = reportFailures(results, "되돌리지");
        dispatch({
          type: "relocate",
          changes: done.map((result) => ({
            id: result.path,
            next: { trashed: false, trashedPath: null, src: convertFileSrc(result.path) },
          })),
        });
        if (done.length > 0) showToast(`${done.length}개를 복원했습니다`);
      },
      (error) => showToast(String(error)),
    );

  // 오른쪽 클릭 메뉴와 일괄 작업 막대가 함께 쓴다.
  const moveTo = (ids: string[], folder: string) => {
    const target = folderViews.find((view) => view.name === folder && view.missing === null);
    if (!target) return;
    moveItems(ids, target.id).then(
      (results) => {
        const done = reportFailures(results, "옮기지");
        dispatch({
          type: "relocate",
          changes: done.map((result) => ({
            id: result.path,
            next: { id: result.newPath!, path: result.newPath!, src: convertFileSrc(result.newPath!), folder, folderId: target.id },
          })),
        });
        remapIds(new Map(done.map((result) => [result.path, result.newPath!])));
        if (done.length > 0) showToast(`${done.length}개를 ${folder} 폴더로 옮겼습니다`);
      },
      (error) => showToast(String(error)),
    );
  };

  const rename = (id: string, name: string) =>
    renameItem(id, name).then(
      (renamed) => {
        const newName = renamed.split(/[\\/]/).pop() ?? name;
        dispatch({ type: "relocate", changes: [{ id, next: { id: renamed, path: renamed, name: newName, src: convertFileSrc(renamed) } }] });
        remapIds(new Map([[id, renamed]]));
        return true;
      },
      (error) => {
        showToast(String(error));
        return false;
      },
    );

  const deleteForever = (ids: string[]) =>
    deleteFromTrash(ids).then(
      (results) => {
        const done = reportFailures(results, "영구 삭제하지").map((result) => result.path);
        dispatch({ type: "deleteForever", ids: done });
        setSelected((current) => current.filter((id) => !done.includes(id)));
        if (done.length > 0) showToast(`${done.length}개를 영구 삭제했습니다`);
      },
      (error) => showToast(String(error)),
    );

  // 격자의 키보드 조작. 크게 보기와 메뉴가 열려 있으면 그쪽이 키를 받는다.
  useEffect(() => {
    if (viewerId || menu) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [role='menu']")) return;
      const ids = visibleSelection.map((item) => item.id);
      const current = focusId && orderedIds.includes(focusId) ? focusId : null;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setSelected(orderedIds);
        return;
      }
      if (event.key.startsWith("Arrow")) {
        event.preventDefault();
        const next = neighbour(current, event.key, orderedIds);
        if (next) select(next, { toggle: false, range: event.shiftKey });
      } else if ((event.key === "Enter" || event.key === " ") && current) {
        event.preventDefault();
        setViewerId(current);
      } else if (event.key === "Escape") clearSelection();
      else if (event.key === "Delete" && ids.length > 0 && place.type !== "trash") trash(ids);
      else if ((event.key === "f" || event.key === "F") && ids.length > 0) dispatch({ type: "toggleFavorite", ids });
      else if (/^[0-5]$/.test(event.key) && ids.length > 0) dispatch({ type: "patch", ids, patch: { rating: Number(event.key) } });
      else if (event.key === "i" || event.key === "I") setInfoOpen((open) => !open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const menuTargets = menu ? items.filter((item) => menu.ids.includes(item.id)) : [];
  const openMenu = (id: string, x: number, y: number) => {
    // 고른 항목 위에서 누르면 고른 항목 전체에, 아니면 그 항목만 고르고 메뉴를 연다.
    const ids = selectedSet.has(id) ? visibleSelection.map((item) => item.id) : [id];
    if (!selectedSet.has(id)) {
      setSelected([id]);
      setAnchor(id);
    }
    setFocusId(id);
    setMenu({ x, y, ids });
  };

  const infoPanel = (
    <InfoPanel
      selection={viewerId ? ordered.filter((item) => item.id === viewerId) : visibleSelection}
      visible={ordered}
      palette={viewerId ? palettes[viewerId] : visibleSelection.length === 1 ? palettes[visibleSelection[0].id] : undefined}
      allTags={tags}
      colorFilter={filters.color}
      dispatch={dispatch}
      onColorFilter={(hex) => {
        setFilters({ ...filters, color: filters.color === hex ? null : hex });
        setViewerId(null);
      }}
      onTrash={trash}
      onRename={rename}
    />
  );

  const emptyMessage =
    loaded && folderViews.length === 0 ? (
      <EmptyState title="아직 고른 폴더가 없습니다" action={{ label: "폴더 추가", run: addFolder }} />
    ) : placeFolder?.missing ? (
      <EmptyState
        title={placeFolder.missing}
        action={{
          label: "목록에서 빼기",
          run: () =>
            removeFolder(placeFolder.id).then((view) => {
              applyLibrary(view);
              changePlace({ type: "all" });
            }, (error) => showToast(String(error))),
        }}
      />
    ) : !loaded ? (
      <EmptyState title="폴더를 읽는 중입니다" />
    ) : place.type === "trash" && placeItems.length === 0 ? (
      <EmptyState title="휴지통이 비어 있습니다" />
    ) : placeItems.length === 0 ? (
      // 사용법 안내문 대신 할 일을 단추로 둔다. 끌어 놓기는 창 전체가 받는다.
      <EmptyState title={`${placeLabel(place)}에 항목이 없습니다`} />
    ) : (
      <EmptyState title="조건에 맞는 항목이 없습니다" action={{ label: "거르기와 검색 지우기", run: () => setFilters(emptyFilters) }} />
    );

  const sheetOpen = sidebarOpen || (infoOpen && (viewerId !== null || !wideLayout()));

  return (
    <>
    {/* 아래 시트가 열리면 뒤 화면이 0.97배로 물러난다(tastepin 드로어). */}
    <motion.div
      animate={{ scale: sheetOpen ? 0.97 : 1 }}
      transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
      className="flex h-dvh flex-col bg-[var(--surface)]"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 px-2 sm:px-3">
        <button
          type="button"
          aria-label="보관함 목록"
          onClick={() => setSidebarOpen(true)}
          className="grid size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)] md:hidden"
        >
          <MenuIcon size={18} />
        </button>
        <div className="hidden w-[196px] shrink-0 items-center gap-2 pl-1.5 md:flex">
          <img src="/stillfold-mark.png" alt="" className="size-6 object-contain" />
          <span className="text-[14px] font-[650]">Stillfold</span>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] leading-tight font-[650]">{placeLabel(place)}</h1>
          {/* 달 머리글과 같은 꼴(사진 4, 동영상 1)로 쓰고 없는 형식은 빼서 휴지통에 "동영상 0개, GIF 0개"가 남지 않게 한다. */}
          <p className="truncate text-[13px] leading-tight text-[var(--muted)]">
            {kindSummary(counts) || "항목 없음"}
            {ordered.length !== placeItems.length && ` (전체 ${placeItems.length}개 중)`}
          </p>
        </div>
        {place.type === "trash" && placeItems.length > 0 && (
          <TwoStepButton label="휴지통 비우기" armedLabel="정말 비우기" onConfirm={() => deleteForever(placeItems.map((item) => item.id))} />
        )}
        <label className="flex h-8 w-[min(260px,38vw)] items-center gap-2 rounded-md bg-[var(--hover)] px-2.5 text-[var(--muted)] focus-within:ring-2 focus-within:ring-[var(--accent)]">
          <SearchIcon size={16} />
          <input
            type="search"
            aria-label="이름, 태그, 메모 검색"
            placeholder="이름, 태그, 메모"
            value={filters.query}
            onChange={(event) => setFilters({ ...filters, query: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Escape") event.currentTarget.blur();
            }}
            className="min-w-0 flex-1 bg-transparent text-[var(--ink)] outline-none placeholder:text-[var(--faint)]"
          />
        </label>
        <button
          type="button"
          aria-label="폴더 추가"
          onClick={addFolder}
          className="grid size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--ink)] md:hidden"
        >
          <ImportIcon size={18} />
        </button>
        <button
          type="button"
          aria-label="정보 패널"
          aria-pressed={infoOpen}
          onClick={() => setInfoOpen((open) => !open)}
          // 켜진 상태는 크게 보기의 정보 단추처럼 면으로 보인다. 글자색만 바꾸면 본문색과 보조색 차이라 잘 보이지 않았다.
          className={`grid size-8 place-items-center rounded-md ${infoOpen ? "bg-[var(--accent-soft)] text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]"}`}
        >
          <InfoIcon size={18} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[212px] shrink-0 bg-[var(--panel)] md:block">
          <Sidebar items={items} place={place} folders={folderViews} onPlace={changePlace} onAddFolder={addFolder} />
        </aside>

        <main className="relative flex min-w-0 flex-1 flex-col" aria-label={`${placeLabel(place)} 격자`}>
          <FilterBar
            filters={filters}
            onFilters={setFilters}
            placeItems={placeItems}
            tags={tags}
            sort={sort}
            onSort={setSort}
            rowHeight={rowHeight}
            onRowHeight={setRowHeight}
          />
          <Grid
            groups={groups}
            rowHeight={rowHeight}
            selected={selectedSet}
            focusId={focusId}
            empty={emptyMessage}
            onSelect={select}
            onClearSelection={clearSelection}
            onOpen={(id) => (place.type === "trash" ? undefined : setViewerId(id))}
            onContextMenu={openMenu}
          />
          <SelectionBar
            count={visibleSelection.length}
            allFavorite={visibleSelection.every((item) => item.favorite)}
            inTrash={place.type === "trash"}
            onFavorite={() => dispatch({ type: "toggleFavorite", ids: visibleSelection.map((item) => item.id) })}
            onTrash={() => trash(visibleSelection.map((item) => item.id))}
            onRestore={() => restore(visibleSelection.map((item) => item.id))}
            folders={folderNames}
            sharedFolder={visibleSelection.every((item) => item.folder === visibleSelection[0]?.folder) ? visibleSelection[0]?.folder : undefined}
            onMove={(folder) => moveTo(visibleSelection.map((item) => item.id), folder)}
            onClear={clearSelection}
          />
        </main>

        {infoOpen && !viewerId && (
          <aside className="hidden w-[288px] shrink-0 overflow-y-auto bg-[var(--panel)] thin-scroll lg:block" aria-label="정보">
            {infoPanel}
          </aside>
        )}
      </div>

    </motion.div>

      {/* 좁은 화면에서는 목록과 정보 패널을 옆에서 밀려 나오는 서랍으로 띄운다. */}
      <AnimatePresence>
        {sidebarOpen && (
          <Sheet onClose={() => setSidebarOpen(false)} label="보관함 목록" className="md:hidden">
            <Sidebar items={items} place={place} folders={folderViews} onPlace={changePlace} onAddFolder={addFolder} />
          </Sheet>
        )}
        {/* 크게 보기 중에는 md 이상에서 옆 패널을 쓰므로 그보다 좁을 때만 서랍을 크게 보기 위로 띄운다. */}
        {infoOpen && (
          <Sheet onClose={() => setInfoOpen(false)} label="정보" raised={Boolean(viewerId)} className={viewerId ? "md:hidden" : "lg:hidden"}>
            {infoPanel}
          </Sheet>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {viewerId && viewerIndex >= 0 && (
          <div className="fixed inset-0 z-30 flex">
            <div className="min-w-0 flex-1">
              <Viewer
                items={ordered}
                index={viewerIndex}
                onIndex={(index) => {
                  setViewerId(orderedIds[index]);
                  setFocusId(orderedIds[index]);
                  setSelected([orderedIds[index]]);
                  setAnchor(orderedIds[index]);
                }}
                onClose={() => setViewerId(null)}
                onFavorite={(id) => dispatch({ type: "toggleFavorite", ids: [id] })}
                onTrash={(id) => trash([id])}
                infoOpen={infoOpen}
                onToggleInfo={() => setInfoOpen((open) => !open)}
              />
            </div>
            {infoOpen && (
              <aside className="hidden w-[288px] shrink-0 overflow-y-auto bg-[var(--panel)] thin-scroll md:block" aria-label="정보">
                {infoPanel}
              </aside>
            )}
          </div>
        )}
      </AnimatePresence>

      {menu && menuTargets.length > 0 && (
        <ContextMenu
          menu={menu}
          targets={menuTargets}
          sort={sort}
          onClose={() => setMenu(null)}
          onOpen={() => setViewerId(menu.ids[0])}
          onSort={setSort}
          onFavorite={() => dispatch({ type: "toggleFavorite", ids: menu.ids })}
          onColorTag={(colorTag) => dispatch({ type: "patch", ids: menu.ids, patch: { colorTag } })}
          onRating={(rating) => dispatch({ type: "patch", ids: menu.ids, patch: { rating } })}
          folders={folderNames}
          onMove={(folder) => moveTo(menu.ids, folder)}
          onTrash={() => trash(menu.ids)}
          onRestore={() => restore(menu.ids)}
          onDeleteForever={() => deleteForever(menu.ids)}
        />
      )}


      <Toasts toasts={toasts} onDismiss={dismissToast} />

    </>
  );
}

// 방향키로 옮길 다음 항목. 위아래는 화면에서 바로 위나 아래 줄 중 가로 가운데가 가장 가까운 칸이다.
function neighbour(current: string | null, key: string, ids: string[]): string | null {
  if (ids.length === 0) return null;
  if (!current) return ids[0];
  const index = ids.indexOf(current);
  if (key === "ArrowLeft") return ids[Math.max(0, index - 1)];
  if (key === "ArrowRight") return ids[Math.min(ids.length - 1, index + 1)];
  const cells = ids.map((id) => ({ id, rect: document.querySelector(`[data-item="${CSS.escape(id)}"]`)?.getBoundingClientRect() }));
  const from = cells[index].rect;
  if (!from) return current;
  const centerX = from.left + from.width / 2;
  const down = key === "ArrowDown";
  const candidates = cells.filter(({ rect }) => rect && (down ? rect.top > from.bottom - 2 : rect.bottom < from.top + 2));
  if (candidates.length === 0) return current;
  const nearestRowTop = down
    ? Math.min(...candidates.map(({ rect }) => rect!.top))
    : Math.max(...candidates.map(({ rect }) => rect!.top));
  const row = candidates.filter(({ rect }) => Math.abs(rect!.top - nearestRowTop) < 2);
  row.sort((a, b) => Math.abs(a.rect!.left + a.rect!.width / 2 - centerX) - Math.abs(b.rect!.left + b.rect!.width / 2 - centerX));
  return row[0].id;
}

function EmptyState({ title, action }: { title: string; action?: { label: string; run: () => void } }) {
  return (
    <div className="flex max-w-xs flex-col items-center gap-2 text-center">
      <p className="text-[15px] font-[650]">{title}</p>
      {action && (
        <button type="button" onClick={action.run} className="mt-2 h-8 rounded-md border border-[var(--line)] px-3 hover:bg-[var(--hover)]">
          {action.label}
        </button>
      )}
    </div>
  );
}

// 지우기는 같은 자리를 3초 안에 한 번 더 눌러야 실행한다(tastepin 삭제 확인: 제자리 두 번, 빨간 면).
function TwoStepButton({ label, armedLabel, onConfirm }: { label: string; armedLabel: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.95 }}
      transition={{ duration: 0.12 }}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
      className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 whitespace-nowrap ${
        armed ? "bg-[#d8383e] font-[650] text-white" : "text-[#d8383e] hover:bg-[var(--hover)] dark:text-[#ff6b70]"
      }`}
    >
      <TrashIcon size={16} />
      {armed ? armedLabel : label}
    </motion.button>
  );
}

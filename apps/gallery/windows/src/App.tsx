import { orderedGroups, readSort, type SortPreference } from "../../shared/sort";
// Windows 갤러리. 왼쪽 목록, 가운데 격자, 오른쪽 정보 패널의 3단에 크게 보기를 겹쳐 띄운다.
// 화면 구성은 오늘의레퍼런스 2026-11-23-gallery 완성작(r1 Eagle, r2 Microsoft 사진, r3 Picsee, r5 Pixea 조합)을 따랐다.
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { AnimatePresence, motion } from "motion/react";
import { getRestoredFrame } from "lastframe";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import galleryLogo from "../src-tauri/icons/gallery/128x128.png";
import {
  addRoots,
  deleteFiles,
  editInScreenNote,
  moveFiles,
  onOpenFile,
  openExternal,
  removeRoot,
  reveal,
  takeOpenedFile,
  type ExternalView,
} from "./api";

import { Compare } from "./components/Compare";
import { ContextMenu, type MenuState } from "./components/ContextMenu";
import { FilterBar } from "./components/FilterBar";
import { GridSkeleton } from "./components/GridSkeleton";
import { Grid, type SelectMods } from "./components/Grid";
import { FolderIcon, InfoIcon, MenuIcon, SearchIcon, TrashIcon } from "./components/Icons";
import { InfoPanel } from "./components/InfoPanel";
import { SelectionBar } from "./components/SelectionBar";
import { Sheet } from "./components/Sheet";
import { Sidebar } from "./components/Sidebar";
import { maxToasts, Toasts, type Toast } from "./components/Toasts";
import { Viewer } from "./components/Viewer";
import {
  allTags,
  applyFilters,
  canCompare,
  countByKind,
  emptyFilters,
  folderChoices,
  folderLabel,
  kindSummary,
  itemsInPlace,
  placeLabel,
  libraryReducer,
  type EditAction,
  type Filters,
  type MediaItem,
  type Place,
} from "./library";
import { isNear } from "./palette";
import { useLibrary } from "./useLibrary";
import { useDelayedFlag } from "./useDelayedFlag";
import { useMediaQuery } from "./useMediaQuery";
import { useGalleryFrameReady } from "./useGalleryFrameReady";

const wideLayout = () => window.innerWidth >= 1100;

export function App() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const showToast = useCallback(
    (message: string, undo?: () => void) =>
      setToasts((current) => [...current, { id: Date.now() + Math.random(), message, undo }].slice(-maxToasts)),
    [],
  );
  const { items, pending, roots, hiddenRoots, palettes, loadState, reload, edit, removeItems, setHidden } = useLibrary(showToast);
  const [place, setPlace] = useState<Place>({ type: "all" });
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [sort, setSort] = useState(readSort);
  const chooseSort = (next: SortPreference) => {
    setSort(next);
    try {
      localStorage.setItem("gallery.sort", JSON.stringify(next));
    } catch {
      showToast("정렬 설정을 저장하지 못했습니다");
    }
  };
  const [thumbSize, setThumbSize] = useState(140);
  const [selected, setSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  // Windows에서 "열기"로 연 보관함 밖 파일과 같은 폴더의 항목. 열려 있는 동안 크게 보기는 이 목록을 넘긴다.
  const [opened, setExternal] = useState<ExternalView | null>(null);
  const external = useMemo(
    () => opened && { ...opened, items: pending.reduce(libraryReducer, opened.items) },
    [opened, pending],
  );
  // 비교하는 두 항목의 id. 화면에는 보관함의 최신 항목으로 찾아 그리고, 둘 중 하나라도 사라지면 닫는다.
  const [compareIds, setCompareIds] = useState<[string, string] | null>(null);
  const [infoOpen, setInfoOpen] = useState(wideLayout);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [dropping, setDropping] = useState(false);
  // Tailwind md(768px)와 lg(1024px). 이보다 좁으면 목록과 정보 패널을 옆 칸 대신 아래 시트로 연다.
  const mdUp = useMediaQuery("(min-width: 768px)");
  const lgUp = useMediaQuery("(min-width: 1024px)");
  const sidebarAsSheet = !mdUp;
  // 크게 보기 중에는 md 이상에서 옆 칸을 쓴다.
  const infoAsSheet = viewerId || external ? !mdUp : !lgUp;
  const showSkeleton = useDelayedFlag(loadState === "loading");
  useGalleryFrameReady(loadState !== "loading" && !showSkeleton);

  const matchesColor = useCallback((item: MediaItem, color: string) => isNear(palettes[item.id] ?? [], color), [palettes]);
  const groups = useMemo(() => {
    const filtered = applyFilters(itemsInPlace(items, place, hiddenRoots), filters, matchesColor);
    return orderedGroups(filtered, sort, place.type === "trash", filters.query);
  }, [items, place, hiddenRoots, filters, sort, matchesColor]);
  const ordered = groups.flatMap((group) => group.items);
  const orderedIds = ordered.map((item) => item.id);
  // Ctrl+A로 수천 개를 고른 뒤에도 렌더마다 목록 크기에 비례하는 비용만 들게 Set으로 찾는다.
  const selectedIds = new Set(selected);
  const visibleSelection = ordered.filter((item) => selectedIds.has(item.id));
  const selectedSet = new Set(visibleSelection.map((item) => item.id));
  const viewerIndex = viewerId ? orderedIds.indexOf(viewerId) : -1;
  const compareItems = (compareIds ?? []).map((id) => items.find((item) => item.id === id)).filter((item): item is MediaItem => item !== undefined);
  const comparing = compareItems.length === 2;
  const externalIndex = external ? external.items.findIndex((item) => item.id === external.id) : -1;
  const counts = countByKind(ordered);
  const placeItems = itemsInPlace(items, place, hiddenRoots);
  const tags = allTags(items.filter((item) => !item.trashed));
  const folders = folderChoices(items, roots);

  const dismissToast = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);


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
    edit({ type: "patch", ids, patch: { trashed: true, trashOrder: Date.now() } }, items, () => {
      showToast(`${ids.length}개를 휴지통으로 옮겼습니다`, () => edit({ type: "patch", ids, patch: { trashed: false } }));
    });
    setSelected((current) => current.filter((id) => !ids.includes(id)));
  };

  const restore = (ids: string[]) => {
    edit({ type: "patch", ids, patch: { trashed: false } }, items, () => showToast(`${ids.length}개를 복원했습니다`));
  };

  // 갤러리의 휴지통에서 지우면 원본 파일을 Windows 휴지통으로 옮긴다. 거기서 다시 꺼낼 수 있다.
  const deleteForever = async (ids: string[]) => {
    try {
      const result = await deleteFiles(ids);
      removeItems(result.deleted);
      setSelected((current) => current.filter((id) => !result.deleted.includes(id)));
      if (result.deleted.length > 0) showToast(`${result.deleted.length}개 파일을 Windows 휴지통으로 옮겼습니다`);
      for (const failure of result.failed) showToast(`옮기지 못했습니다. ${failure}`);
    } catch (error) {
      showToast(`파일을 옮기지 못했습니다: ${String(error)}`);
    }
  };

  // 고르거나 끌어 놓은 폴더를 보관함에 더하고, 하나라도 더해졌으면 그 폴더를 연다.
  const addFolders = async (paths: string[]) => {
    if (paths.length === 0) return;
    try {
      const result = await addRoots(paths);
      for (const reason of result.skipped) showToast(`더하지 않았습니다. ${reason}`);
      if (result.added.length === 0) return;
      await reload();
      changePlace({ type: "folder", root: result.added[0], dir: "" });
      showToast(result.added.length > 1 ? `폴더 ${result.added.length}개를 더했습니다` : `${result.added[0]} 폴더를 더했습니다`);
    } catch (error) {
      showToast(`폴더를 더하지 못했습니다: ${String(error)}`);
    }
  };

  const pickFolders = async () => {
    const picked = await open({ directory: true, multiple: true, title: "보관함에 더할 폴더" });
    if (picked) await addFolders(Array.isArray(picked) ? picked : [picked]);
  };

  const dropRoot = async (root: string) => {
    try {
      await removeRoot(root);
      if (place.type === "folder" && place.root === root) changePlace({ type: "all" });
      await reload();
      showToast("보관함에서 뺐습니다. 폴더와 파일은 그대로 있습니다");
    } catch (error) {
      showToast(`폴더를 빼지 못했습니다: ${String(error)}`);
    }
  };

  const editImage = (id: string) => editInScreenNote(id).catch((error) => showToast(`Screen Note를 열지 못했습니다: ${String(error)}`));

  // 보관함 밖에서 연 파일을 보는 동안의 편집은 그 목록에도 같은 편집을 입힌다. 즐겨찾기 뒤집기도 그 목록으로 판단한다.
  const editVisible = (action: EditAction) => {
    if (!external) return void edit(action);
    edit(action, external.items, (op) => {
      setExternal((current) => current && { ...current, items: libraryReducer(current.items, op) });
    });
  };

  // Windows가 "열기"로 넘긴 파일을 연다. 처음 켤 때는 Rust가 받아 둔 경로를, 켜져 있을 때는 이벤트로 받은 경로를 쓴다.
  const openFile = useCallback(
    async (path: string) => {
      try {
        setExternal(await openExternal(path));
        setViewerId(null);
      } catch (error) {
        showToast(`열지 못했습니다: ${String(error)}`);
      }
    },
    [showToast],
  );
  useEffect(() => {
    void takeOpenedFile().then((path) => {
      if (path) void openFile(path);
    });
    const unlisten = onOpenFile((path) => void openFile(path));
    return () => void unlisten.then((stop) => stop());
  }, [openFile]);

  const revealItem = (id: string) => reveal(id).catch((error) => showToast(`탐색기를 열지 못했습니다: ${String(error)}`));

  // 오른쪽 클릭 메뉴와 일괄 작업 막대가 함께 쓴다. 옮긴 파일은 새 경로로 다시 읽어 와야 하므로 보관함을 다시 불러온다.
  const moveTo = async (ids: string[], dest: string) => {
    try {
      const result = await moveFiles(ids, dest);
      if (result.moved.length > 0) {
        setSelected((current) => current.filter((id) => !result.moved.includes(id)));
        showToast(`${result.moved.length}개를 ${folderLabel(dest)} 폴더로 옮겼습니다`);
        await reload();
      }
      for (const failure of result.failed) showToast(`옮기지 못했습니다. ${failure}`);
    } catch (error) {
      showToast(`옮기지 못했습니다: ${String(error)}`);
    }
  };

  const moveElsewhere = async (ids: string[]) => {
    const picked = await open({ directory: true, multiple: false, title: "옮길 폴더" });
    if (typeof picked === "string") await moveTo(ids, picked);
  };

  const copyPaths = async (ids: string[]) => {
    const paths = items.filter((item) => ids.includes(item.id)).map((item) => item.path);
    try {
      await navigator.clipboard.writeText(paths.join("\r\n"));
      showToast(paths.length > 1 ? `경로 ${paths.length}개를 복사했습니다` : "경로를 복사했습니다");
    } catch {
      showToast("경로를 복사하지 못했습니다");
    }
  };

  // 탐색기에서 폴더나 파일을 끌어 오면 창 전체를 놓을 자리로 보여 준다. 웹뷰의 끌어 놓기는 경로를 주지 않아 Tauri 이벤트를 쓴다.
  // 구독은 한 번만 하고, 놓을 때는 마지막 렌더의 addFolders를 부른다.
  const latestAddFolders = useRef(addFolders);
  useEffect(() => {
    latestAddFolders.current = addFolders;
  });
  useEffect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === "enter") setDropping(true);
      else if (event.payload.type === "leave") setDropping(false);
      else if (event.payload.type === "drop") {
        setDropping(false);
        void latestAddFolders.current(event.payload.paths);
      }
    });
    return () => void unlisten.then((stop) => stop());
  }, []);

  // WebView2의 브라우저 메뉴(저장, 검사 등) 대신 앱의 메뉴만 쓴다. 입력칸에서는 붙여넣기 메뉴를 남긴다.
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest("input, textarea")) event.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  // 격자의 키보드 조작. 크게 보기와 메뉴가 열려 있으면 그쪽이 키를 받는다.
  useEffect(() => {
    if (viewerId || external || comparing || menu) return;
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
      else if ((event.key === "f" || event.key === "F") && ids.length > 0) edit({ type: "toggleFavorite", ids });
      else if (/^[0-5]$/.test(event.key) && ids.length > 0) edit({ type: "patch", ids, patch: { rating: Number(event.key) } });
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
      selection={
        external
          ? external.items.filter((item) => item.id === external.id)
          : viewerId
            ? ordered.filter((item) => item.id === viewerId)
            : visibleSelection
      }
      visible={ordered}
      palette={
        external
          ? external.palettes[external.id]
          : viewerId
            ? palettes[viewerId]
            : visibleSelection.length === 1
              ? palettes[visibleSelection[0].id]
              : undefined
      }
      allTags={tags}
      colorFilter={filters.color}
      onEdit={editVisible}
      onReveal={revealItem}
      onColorFilter={(hex) => {
        setFilters({ ...filters, color: filters.color === hex ? null : hex });
        setViewerId(null);
        setExternal(null);
      }}
      onTrash={external ? undefined : trash}
    />
  );

  // 처음 읽는 동안은 비워 두고, 300ms를 넘기면 스켈레톤을 띄운다.
  const emptyMessage =
    loadState === "loading" ? null : loadState === "failed" ? (
      <EmptyState icon={<FolderIcon size={32} />} title="보관함을 불러오지 못했습니다" action={{ label: "다시 시도", run: () => void reload() }} />
    ) : roots.length === 0 ? (
      <EmptyState
        icon={<FolderIcon size={32} />}
        title="폴더를 더해 시작하세요"
        body="사진과 동영상이 든 폴더를 고르거나 창에 끌어다 놓으세요."
        action={{ label: "폴더 추가", run: () => void pickFolders() }}
      />
    ) : place.type === "trash" && placeItems.length === 0 ? (
      <EmptyState icon={<TrashIcon size={32} />} title="휴지통이 비어 있습니다" />
    ) : placeItems.length === 0 ? (
      <EmptyState
        icon={<FolderIcon size={32} />}
        title={`${placeLabel(place)}에 항목이 없습니다`}
        body={place.type !== "folder" && hiddenRoots.length > 0 ? `숨긴 폴더 ${hiddenRoots.length}개의 항목은 보이지 않습니다.` : undefined}
      />
    ) : (
      <EmptyState
        icon={<SearchIcon size={32} />}
        title="조건에 맞는 항목이 없습니다"
        action={{ label: "거르기 지우기", run: () => setFilters(emptyFilters) }}
      />
    );

  const sheetOpen = (sidebarOpen && sidebarAsSheet) || (infoOpen && infoAsSheet);

  // 넓은 화면의 옆 칸과 좁은 화면의 서랍이 같은 목록을 그린다.
  const sidebarProps = {
    items,
    roots,
    hiddenRoots,
    place,
    onPlace: changePlace,
    onAddFolder: () => void pickFolders(),
    onRemoveRoot: (root: string) => void dropRoot(root),
    onToggleHidden: (root: string, hidden: boolean) => void setHidden(root, hidden),
  };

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
          <img src={galleryLogo} alt="" width={24} height={24} className="shrink-0" />
          <span className="text-[14px] font-[650]">갤러리</span>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] leading-tight font-[650]">{placeLabel(place)}</h1>
          <p className="truncate text-[13px] leading-tight text-[var(--muted)]">
            {/* 달 머리글과 같은 꼴(사진 4, 동영상 1)로 쓰고 없는 형식은 뺀다. 비었으면 격자의 빈 상태가 알리므로 쓰지 않는다. */}
            {kindSummary(counts)}
            {ordered.length !== placeItems.length && ` (전체 ${placeItems.length}개 중)`}
          </p>
        </div>
        {place.type === "trash" && placeItems.length > 0 && (
          <TwoStepButton label="모두 Windows 휴지통으로" armedLabel="정말 옮기기" onConfirm={() => void deleteForever(placeItems.map((item) => item.id))} />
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
          onClick={() => void pickFolders()}
          className="grid size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--ink)] md:hidden"
        >
          <FolderIcon size={18} />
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
          <Sidebar {...sidebarProps} />
        </aside>

        <main className="relative flex min-w-0 flex-1 flex-col" aria-label={`${placeLabel(place)} 격자`}>
          <FilterBar
            filters={filters}
            onFilters={setFilters}
            placeItems={placeItems}
            tags={tags}
            sort={place.type === "trash" || filters.query.trim() ? null : sort}
            onSort={chooseSort}
            thumbSize={thumbSize}
            onThumbSize={setThumbSize}
          />
          {/* 스켈레톤이 떴다면 사라진 뒤 격자 전체가 200ms에 드러나고, 빨리 끝나 스켈레톤이 없었다면 바로 보인다. */}
          <AnimatePresence initial={false}>
            {showSkeleton ? (
              <motion.div key="skeleton" exit={{ opacity: 0 }} transition={{ duration: 0 }} className="min-h-0 flex-1 overflow-hidden">
                <GridSkeleton columnWidth={thumbSize} />
              </motion.div>
            ) : (
              <motion.div
                key="grid"
                initial={getRestoredFrame() ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                className="flex min-h-0 flex-1 flex-col"
              >
                <Grid
                  groups={groups}
                  columnWidth={thumbSize}
                  selected={selectedSet}
                  focusId={focusId}
                  empty={emptyMessage}
                  onSelect={select}
                  onClearSelection={clearSelection}
                  onOpen={(id) => (place.type === "trash" ? select(id, { toggle: true, range: false }) : setViewerId(id))}
                  onContextMenu={openMenu}
                />
              </motion.div>
            )}
          </AnimatePresence>
          <SelectionBar
            targets={visibleSelection}
            folders={folders}
            onMove={(dest) => void moveTo(visibleSelection.map((item) => item.id), dest)}
            onMoveElsewhere={() => void moveElsewhere(visibleSelection.map((item) => item.id))}
            onCompare={canCompare(visibleSelection) ? () => setCompareIds([visibleSelection[0].id, visibleSelection[1].id]) : undefined}
            count={visibleSelection.length}
            allFavorite={visibleSelection.every((item) => item.favorite)}
            inTrash={place.type === "trash"}
            onFavorite={() => edit({ type: "toggleFavorite", ids: visibleSelection.map((item) => item.id) })}
            onTrash={() => trash(visibleSelection.map((item) => item.id))}
            onRestore={() => restore(visibleSelection.map((item) => item.id))}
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
        {sidebarOpen && sidebarAsSheet && (
          <Sheet onClose={() => setSidebarOpen(false)} label="보관함 목록">
            <Sidebar {...sidebarProps} />
          </Sheet>
        )}
        {/* 크게 보기 중에는 md 이상에서 옆 패널을 쓰므로 그보다 좁을 때만 서랍을 크게 보기 위로 띄운다. */}
        {infoOpen && infoAsSheet && (
          <Sheet onClose={() => setInfoOpen(false)} label="정보" raised={Boolean(viewerId || external)}>
            {infoPanel}
          </Sheet>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {external && externalIndex >= 0 ? (
          <div className="fixed inset-0 z-30 flex">
            <div className="min-w-0 flex-1">
              <Viewer
                items={external.items}
                index={externalIndex}
                onIndex={(index) => setExternal((current) => current && { ...current, id: external.items[index].id })}
                onClose={() => setExternal(null)}
                onFavorite={(id) => editVisible({ type: "toggleFavorite", ids: [id] })}
                onEdit={(id) => void editImage(id)}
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
        ) : viewerId && viewerIndex >= 0 && (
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
                onFavorite={(id) => edit({ type: "toggleFavorite", ids: [id] })}
                onTrash={(id) => trash([id])}
                onEdit={(id) => void editImage(id)}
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

      <AnimatePresence>
        {comparing && <Compare items={[compareItems[0], compareItems[1]]} onClose={() => setCompareIds(null)} />}
      </AnimatePresence>

      {menu && menuTargets.length > 0 && (
        <ContextMenu
          menu={menu}
          targets={menuTargets}
          sort={place.type === "trash" || filters.query.trim() ? null : sort}
          onClose={() => setMenu(null)}
          onOpen={() => setViewerId(menu.ids[0])}
          onSort={chooseSort}
          onFavorite={() => edit({ type: "toggleFavorite", ids: menu.ids })}
          onColorTag={(colorTag) => edit({ type: "patch", ids: menu.ids, patch: { colorTag } })}
          onRating={(rating) => edit({ type: "patch", ids: menu.ids, patch: { rating } })}
          onReveal={() => void revealItem(menu.ids[0])}
          onEditInScreenNote={() => void editImage(menu.ids[0])}
          onCompare={() => setCompareIds([menu.ids[0], menu.ids[1]])}
          onCopyPath={() => void copyPaths(menu.ids)}
          folders={folders}
          onMove={(dest) => void moveTo(menu.ids, dest)}
          onMoveElsewhere={() => void moveElsewhere(menu.ids)}
          onTrash={() => trash(menu.ids)}
          onRestore={() => restore(menu.ids)}
          onDeleteForever={() => void deleteForever(menu.ids)}
        />
      )}


      <AnimatePresence>
        {dropping && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-md border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/80 backdrop-blur-sm"
          >
            <div className="flex flex-col items-center gap-3 text-[var(--ink)]">
              <span className="grid size-14 place-items-center rounded-full bg-[var(--raised)] text-[var(--accent)] shadow-[var(--shadow)]">
                <FolderIcon size={26} />
              </span>
              <p className="text-[15px] font-[650]">놓아서 폴더 더하기</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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

// 빈 상태(tastepin): 32px 선 아이콘, 할 일을 먼저 말하는 제목, 한 줄 설명과 주 버튼 하나를 가운데에 둔다.
function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: { label: string; run: () => void } }) {
  return (
    <div className="flex max-w-sm flex-col items-center gap-2 text-center">
      <span className="text-[var(--faint)]">{icon}</span>
      <p className="mt-1 text-[16px] font-[650]">{title}</p>
      {body && <p className="text-[var(--muted)]">{body}</p>}
      {action && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          onClick={action.run}
          className="mt-3 h-10 rounded-md bg-[var(--accent)] px-4 font-[650] text-[var(--on-accent)]"
        >
          {action.label}
        </motion.button>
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

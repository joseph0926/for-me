import { enqueueEdit, favoriteEdit, type PhotoEdit } from "../../shared/edits";
import {
  afterRemoval,
  gridKey,
  selectItems,
  visibleItems,
  type SelectMods,
} from "../../shared/navigation";
import {
  orderedGroups,
  readSort,
  type SortPreference,
} from "../../shared/sort";
// Stillfold 데스크톱: 오늘의레퍼런스 완성작 담음(2026-11-23-gallery)을 시작점으로 꺼냈다.
// 왼쪽 목록, 가운데 격자, 오른쪽 정보 패널의 3단(r1)에 크게 보기를 겹쳐 띄운다. 항목은 사용자가 고른 폴더의 실제 파일이다.
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Compare } from "./components/Compare";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

import { ContextMenu, type MenuState } from "./components/ContextMenu";
import { FilterBar } from "./components/FilterBar";
import { Grid } from "./components/Grid";
import {
  ImportIcon,
  InfoIcon,
  MenuIcon,
  SearchIcon,
  TrashIcon,
} from "./components/Icons";
import { InfoPanel } from "./components/InfoPanel";
import { SelectionBar } from "./components/SelectionBar";
import { Sheet } from "./components/Sheet";
import { Sidebar } from "./components/Sidebar";
import { maxToasts, Toasts, type Toast } from "./components/Toasts";
import { Viewer } from "./components/Viewer";
import {
  chooseAndAddFolder,
  addFolders,
  setFolderHidden,
  canEdit,
  showFile,
  convertFileSrc,
  finishTrash,
  fromScanned,
  loadLibrary,
  metaOf,
  moveItems,
  removeFolder,
  renameItem,
  saveMeta,
  toItems,
  toScanned,
  trashItems,
  type FolderView,
  type LibraryView,
  type Meta,
  type OpResult,
  type Scanned,
} from "./backend";
import {
  allTags,
  canCompare,
  folderChoices,
  type LibraryAction,
  applyFilters,
  countByKind,
  emptyFilters,
  itemsInPlace,
  libraryReducer,
  placeLabel,
  kindSummary,
  type Filters,
  type MediaItem,
  type Place,
} from "./library";
import { retainPreviews } from "./photoPreviews";
import { isNear } from "./palette";
import { cached, retainMedia, type VideoInfo } from "./mediaCache";
import { watchVideoInfo } from "./videoCovers";
import { usePalettes } from "./usePalettes";
import { useVisibleThumbsReady } from "./useVisibleThumbsReady";

const wideLayout = () => window.innerWidth >= 1100;
const noItems: MediaItem[] = [];

export function App() {
  const [savedItems, dispatchItems] = useReducer(
    libraryReducer,
    [] as MediaItem[],
  );
  const [pending, setPending] = useState<PhotoEdit[]>([]);
  const items = useMemo(
    () => pending.reduce(libraryReducer, savedItems),
    [pending, savedItems],
  );
  const confirmed = useRef<MediaItem[]>([]);
  const [folderViews, setFolderViews] = useState<FolderView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const thumbsReady = useVisibleThumbsReady(loaded);
  // 첫 화면의 사진과 색 추출이 동시에 원본을 해독하지 않도록 썸네일이 준비된 뒤 시작한다.
  const [libraryItems, setLibraryItems] = useState(noItems);
  const [place, setPlace] = useState<Place>({ type: "all" });
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const palettes = usePalettes(
    libraryItems,
    !thumbsReady || (filters.kind === "video" && !filters.color),
  );
  const [visitedKinds, setVisitedKinds] = useState<Filters["kind"][]>([null]);
  const changeFilters = (next: Filters) => {
    setFilters(next);
    setVisitedKinds((visited) =>
      visited.includes(next.kind) ? visited : [...visited, next.kind],
    );
  };
  const [sort, setSort] = useState(readSort);
  const chooseSort = (next: SortPreference) => {
    setSort(next);
    try {
      localStorage.setItem("gallery.sort", JSON.stringify(next));
    } catch {
      showToast("정렬 설정을 저장하지 못했습니다");
    }
  };
  const [columnWidth, setColumnWidth] = useState(150);
  const [selected, setSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [finder, setFinder] = useState<{
    request: number;
    items: MediaItem[];
    index: number;
  } | null>(null);
  const finderItems = finder?.items;
  useEffect(() => {
    const sources = new Set(items.map((item) => item.src));
    for (const item of finderItems ?? []) sources.add(item.src);
    retainPreviews(sources);
  }, [items, finderItems]);
  const [requestedId, setViewerId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(wideLayout);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const filterPalettes = filters.color ? palettes : null;
  const matchesColor = useCallback(
    (item: MediaItem, color: string) =>
      isNear(filterPalettes?.[item.id] ?? [], color),
    [filterPalettes],
  );
  const hiddenRoots = useMemo(
    () =>
      folderViews
        .filter((folder) => folder.hidden)
        .map((folder) => folder.path),
    [folderViews],
  );
  const placeItems = useMemo(
    () => itemsInPlace(items, place, hiddenRoots),
    [items, place, hiddenRoots],
  );
  const { kind, color, tags: filterTags, minRating, query } = filters;
  const allKindGroups = useMemo(() => {
    const filtered = applyFilters(
      placeItems,
      { kind: null, color, tags: filterTags, minRating, query },
      matchesColor,
    );
    return orderedGroups(filtered, sort, place.type === "trash", query);
  }, [
    placeItems,
    color,
    filterTags,
    minRating,
    query,
    matchesColor,
    sort,
    place.type,
  ]);
  const tabs = useMemo(
    () =>
      visitedKinds.map((tabKind) => ({
        kind: tabKind,
        groups:
          tabKind === null
            ? allKindGroups
            : allKindGroups.flatMap((group) => {
                const items = group.items.filter(
                  (item) => item.kind === tabKind,
                );
                return items.length ? [{ ...group, items }] : [];
              }),
      })),
    [allKindGroups, visitedKinds],
  );
  const activeTab = tabs.find((tab) => tab.kind === kind);
  const ordered = activeTab?.groups.flatMap((group) => group.items) ?? [];
  const { orderedIds, visibleSelection, selectedSet, viewerIndex, viewerId } =
    visibleItems(ordered, selected, requestedId);
  // 목록에서 빠진 항목이 나중에 다시 보여도 크게 보기를 다시 열지 않는다.
  if (requestedId !== viewerId) setViewerId(viewerId);
  const counts = countByKind(ordered);
  const tags = allTags(items.filter((item) => !item.trashed));

  const showToast = useCallback(
    (message: string, undo?: () => void) =>
      setToasts((current) =>
        [...current, { id: Date.now() + Math.random(), message, undo }].slice(
          -maxToasts,
        ),
      ),
    [],
  );
  const dismissToast = useCallback(
    (id: number) =>
      setToasts((current) => current.filter((toast) => toast.id !== id)),
    [],
  );

  const destinations = useMemo(
    () =>
      folderChoices(
        items,
        folderViews.filter((f) => !f.missing).map((f) => f.path),
      ),
    [items, folderViews],
  );
  const placeFolder =
    place.type === "folder"
      ? folderViews.find((folder) => folder.path === place.root)
      : undefined;

  const revision = useRef(0);
  const savedDuringLoad = useRef<{ through: number; op: PhotoEdit }[]>([]);
  const applyLibrary = useCallback(
    (view: LibraryView) => {
      if (view.revision <= revision.current) return;
      revision.current = view.revision;
      setFolderViews(view.folders);
      // 편집 저장보다 먼저 읽었지만 늦게 도착한 목록에만 저장 결과를 덧씌운다.
      savedDuringLoad.current = savedDuringLoad.current.filter(
        (edit) => edit.through >= view.revision,
      );
      confirmed.current = savedDuringLoad.current.reduce(
        (current, edit) => libraryReducer(current, edit.op),
        toItems(view),
      );
      setLibraryItems(confirmed.current);
      void retainMedia(new Set(confirmed.current.map((item) => item.src)));
      dispatchItems({ type: "replaceAll", items: confirmed.current });
      setLoaded(true);
      if (view.notice) showToast(view.notice);
      if (view.unreadable > 0)
        showToast(`열 수 없는 파일 ${view.unreadable}개는 빼고 보여 줍니다`);
    },
    [showToast],
  );

  useEffect(() => {
    let active = true;
    let busy = false;
    let requested = false;
    const refresh = async () => {
      requested = true;
      if (busy) return;
      busy = true;
      try {
        while (active && requested) {
          requested = false;
          const view = await loadLibrary();
          if (active) applyLibrary(view);
        }
      } catch (e) {
        if (active) showToast(String(e));
      } finally {
        busy = false;
      }
    };
    const watch = listen("library-changed", refresh);
    void watch.then(
      () => {
        if (active) void refresh();
      },
      (e) => {
        if (active) {
          showToast(String(e));
          void refresh();
        }
      },
    );
    const drop = getCurrentWebviewWindow().onDragDropEvent(({ payload }) => {
      if (active && payload.type === "drop")
        addFolders(payload.paths).then(applyLibrary, (e) =>
          showToast(String(e)),
        );
    });
    return () => {
      active = false;
      for (const subscription of [watch, drop])
        void subscription.then(
          (off) => off(),
          () => {},
        );
    };
  }, [applyLibrary, showToast]);

  useEffect(() => {
    let active = true;
    let pending = Promise.resolve();
    let lastRequest = 0;
    // 먼저 알림을 구독한 뒤 시작 전에 도착한 요청까지 순서대로 꺼낸다.
    const receive = () => {
      pending = pending
        .then(async () => {
          if (!active) return;
          const request = ++lastRequest;
          let shown = false;
          let finished = false;
          const emptyMeta: Meta = {
            favorite: false,
            tags: [],
            note: "",
            colorTag: null,
            rating: 0,
          };
          const show = (items: MediaItem[], index: number) => {
            setMenu(null);
            setSidebarOpen(false);
            setViewerId(null);
            setCompareIds([]);
            setFinder({ request, items, index });
          };
          const first = new Channel<Scanned>((item) => {
            if (!active || finished || request !== lastRequest) return;
            shown = true;
            show([fromScanned(item, emptyMeta, null)], 0);
          });
          const result = await invoke<{
            items: Scanned[];
            unreadable: number;
            index: number;
          }>("take_opened_media", { first });
          finished = true;
          if (!active) return;
          if (result.unreadable)
            showToast(
              `파일 ${result.unreadable}개를 열 수 없습니다. 파일 위치와 읽기 권한을 확인하세요.`,
            );
          if (!result.items.length) return;
          const items = result.items.map((item) =>
            fromScanned(item, emptyMeta, null),
          );
          if (shown) {
            // 사진을 이미 닫았다면 이웃 목록이 도착해도 다시 열지 않는다.
            setFinder((current) =>
              current?.request === request
                ? { request, items, index: result.index }
                : current,
            );
          } else show(items, result.index);
        })
        .catch((error) => {
          if (active) showToast(String(error));
        });
    };
    const subscription = listen("finder-open", receive);
    void subscription.then(receive, (error) => {
      if (active) showToast(String(error));
    });
    return () => {
      active = false;
      void subscription.then(
        (unlisten) => unlisten(),
        () => {},
      );
    };
  }, [showToast]);

  const addFolder = () =>
    chooseAndAddFolder().then(
      (view) => {
        if (!view) return;
        applyLibrary(view);
        const added = view.folders.at(-1);
        if (added) changePlace({ type: "folder", root: added.path, dir: "" });
      },
      (error) => showToast(String(error)),
    );

  // 폴더를 다시 읽는 동안에도 사용자가 편집한 항목의 정보만 순서대로 저장한다.
  const pendingWrites = useRef(Promise.resolve());
  const dispatch = (action: LibraryAction) => {
    if (
      action.type === "videoInfo" ||
      action.type === "replaceAll" ||
      action.type === "relocate"
    ) {
      dispatchItems(action);
      return;
    }
    const op =
      action.type === "toggleFavorite"
        ? favoriteEdit(items, action.ids)
        : action;
    enqueueEdit<PhotoEdit>(
      pendingWrites,
      setPending,
      op,
      async (edit) => {
        const ids = new Set("ids" in edit ? edit.ids : [edit.id]);
        const targets = confirmed.current.filter((item) => ids.has(item.id));
        if (targets.length !== ids.size)
          throw new Error("항목의 위치가 바뀌었습니다");
        const next = libraryReducer(targets, edit);
        const through = await saveMeta(
          Object.fromEntries(next.map((item) => [item.id, metaOf(item)])),
        );
        if (through > revision.current)
          savedDuringLoad.current.push({ through, op: edit });
      },
      (saved) => {
        confirmed.current = libraryReducer(confirmed.current, saved);
        dispatchItems(saved);
      },
      showToast,
    );
  };

  // 화면에 들어온 동영상은 표지를 만드는 동안 크기도 읽는다. 늦게 도착한 응답은 파일 버전으로 거른다.
  useEffect(() => {
    let active = true;
    let updates = new Map<string, VideoInfo>();
    let timer: number | undefined;
    const collect = (src: string, info: VideoInfo) => {
      if (!active) return;
      updates.set(src, info);
      timer ??= window.setTimeout(() => {
        dispatchItems({ type: "videoInfo", updates });
        updates = new Map();
        timer = undefined;
      }, 120);
    };
    const stop = watchVideoInfo(collect);
    for (const item of libraryItems) {
      if (item.kind === "video")
        void cached("videos", item.src).then((info) => {
          if (info) collect(item.src, info);
        });
    }
    return () => {
      active = false;
      window.clearTimeout(timer);
      stop();
    };
  }, [libraryItems]);

  // 원본 경로가 바뀐 항목의 고른 상태와 크게 보기를 새 id로 옮긴다.
  const remapIds = (renamed: Map<string, string>) => {
    const swap = (id: string | null) =>
      id && renamed.has(id) ? renamed.get(id)! : id;
    setSelected((current) => current.map((id) => swap(id)!));
    setAnchor((current) => swap(current));
    setFocusId((current) => swap(current));
    setViewerId((current) => swap(current));
  };

  const reportFailures = (results: OpResult[], verb: string) => {
    const failed = results.filter((result) => result.error);
    if (failed.length > 0)
      showToast(`${failed.length}개를 ${verb} 못했습니다: ${failed[0].error}`);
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
    const next = selectItems(orderedIds, selected, anchor, id, mods);
    setSelected(next.selected);
    setAnchor(next.anchor);
  };

  const clearSelection = () => {
    setSelected([]);
    setAnchor(null);
  };

  const trash = (ids: string[]) => {
    if (ids.length === 0) return;
    if (viewerId && ids.includes(viewerId)) {
      // 크게 보기에서 지우면 같은 자리의 다음 항목, 마지막이었다면 앞 항목으로 넘어간다.
      setViewerId(afterRemoval(orderedIds, viewerIndex, ids));
    }
    const targets = items.filter(
      (item) => ids.includes(item.id) && !item.trashed,
    );
    void pendingWrites.current
      .then(async () => {
        const done = reportFailures(
          await trashItems(targets.map(toScanned)),
          "휴지통으로 옮기지",
        );
        const moved = new Set(done.map((result) => result.path));
        setSelected((current) => current.filter((id) => !moved.has(id)));
        if (done.length) {
          applyLibrary(await loadLibrary());
          showToast(`${done.length}개를 휴지통으로 옮겼습니다`, () =>
            restore(done.map((result) => result.newId!)),
          );
        }
      })
      .catch((error) => showToast(String(error)));
  };

  const finish = async (ids: string[], restoring: boolean) => {
    try {
      await pendingWrites.current;
      const results = await finishTrash(ids, restoring);
      const done = reportFailures(
        results,
        restoring ? "되돌리지" : "영구 삭제하지",
      );
      if (!done.length) return;
      const removed = new Set(done.map((result) => result.path));
      setSelected((current) => current.filter((id) => !removed.has(id)));
      applyLibrary(await loadLibrary());
      showToast(
        `${done.length}개를 ${restoring ? "복원" : "영구 삭제"}했습니다`,
      );
    } catch (error) {
      showToast(String(error));
    }
  };
  const restore = (ids: string[]) => finish(ids, true);
  const deleteForever = (ids: string[]) => finish(ids, false);

  // 오른쪽 클릭 메뉴와 일괄 작업 막대가 함께 쓴다.
  const moveTo = async (ids: string[], destination: string | null) => {
    try {
      await pendingWrites.current;
      const results = await moveItems(ids, destination);
      const moved = reportFailures(results, "옮기지");
      if (moved.length) {
        applyLibrary(await loadLibrary());
        remapIds(new Map(moved.map((result) => [result.path, result.newId!])));
        showToast(`${moved.length}개를 옮겼습니다`);
      }
    } catch (error) {
      showToast(String(error));
    }
  };

  const rename = async (id: string, name: string) => {
    try {
      await pendingWrites.current;
      const renamed = await renameItem(id, name);
      const change: LibraryAction = {
        type: "relocate",
        changes: [
          {
            id,
            next: {
              id: renamed,
              path: renamed,
              name,
              src: convertFileSrc(renamed),
            },
          },
        ],
      };
      confirmed.current = libraryReducer(confirmed.current, change);
      dispatchItems(change);
      remapIds(new Map([[id, renamed]]));
    } catch (error) {
      showToast(String(error));
    }
  };

  const pair = compareIds.map((id) =>
    items.find((item) => item.id === id && !item.trashed),
  );
  const comparing: [MediaItem, MediaItem] | null =
    pair[0] && pair[1] ? [pair[0], pair[1]] : null;
  const openCompare = (targets: MediaItem[]) =>
    setCompareIds(targets.map((item) => item.id));
  const externalAction = (item: MediaItem, edit: boolean) =>
    showFile(item, edit).catch((error) => showToast(String(error)));
  const sidebarProps = {
    items,
    folders: folderViews,
    hiddenRoots,
    place,
    onPlace: changePlace,
    onAddFolder: addFolder,
    onRemoveRoot: (root: string) => {
      const folder = folderViews.find((view) => view.path === root);
      if (folder)
        removeFolder(folder.id).then(
          (view) => {
            applyLibrary(view);
            if (place.type === "folder" && place.root === root)
              changePlace({ type: "all" });
          },
          (e) => showToast(String(e)),
        );
    },
    onToggleHidden: (root: string, hidden: boolean) => {
      const folder = folderViews.find((view) => view.path === root);
      if (folder)
        setFolderHidden(folder.id, hidden).then(applyLibrary, (e) =>
          showToast(String(e)),
        );
    },
  };

  // 격자의 키보드 조작. 크게 보기와 메뉴가 열려 있으면 그쪽이 키를 받는다.
  useEffect(() => {
    if (viewerId || finder || comparing || menu) return;
    const onKey = (event: KeyboardEvent) =>
      gridKey(event, orderedIds, selectedSet, focusId, place.type === "trash", {
        select,
        clear: clearSelection,
        selectAll: setSelected,
        open: setViewerId,
        trash,
        favorite: (ids) => dispatch({ type: "toggleFavorite", ids }),
        rate: (ids, rating) =>
          dispatch({ type: "patch", ids, patch: { rating } }),
        toggleInfo: () => setInfoOpen((open) => !open),
      });
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const menuTargets = menu
    ? items.filter((item) => menu.ids.includes(item.id))
    : [];
  const openMenu = (id: string, x: number, y: number) => {
    // 고른 항목 위에서 누르면 고른 항목 전체에, 아니면 그 항목만 고르고 메뉴를 연다.
    const ids = selectedSet.has(id)
      ? visibleSelection.map((item) => item.id)
      : [id];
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
        viewerId
          ? ordered.filter((item) => item.id === viewerId)
          : visibleSelection
      }
      visible={ordered}
      palette={
        viewerId
          ? palettes[viewerId]
          : visibleSelection.length === 1
            ? palettes[visibleSelection[0].id]
            : undefined
      }
      allTags={tags}
      colorFilter={filters.color}
      dispatch={dispatch}
      onColorFilter={(hex) => {
        setFilters({ ...filters, color: filters.color === hex ? null : hex });
        setViewerId(null);
      }}
      onTrash={trash}
      onReveal={(item) => externalAction(item, false)}
      onRename={rename}
    />
  );

  const emptyMessage =
    loaded && folderViews.length === 0 ? (
      <EmptyState
        title="아직 고른 폴더가 없습니다"
        action={{ label: "폴더 추가", run: addFolder }}
      />
    ) : placeFolder?.missing ? (
      <EmptyState
        title={placeFolder.missing}
        action={{
          label: "목록에서 빼기",
          run: () =>
            removeFolder(placeFolder.id).then(
              (view) => {
                applyLibrary(view);
                changePlace({ type: "all" });
              },
              (error) => showToast(String(error)),
            ),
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
      <EmptyState
        title="조건에 맞는 항목이 없습니다"
        action={{
          label: "거르기와 검색 지우기",
          run: () => setFilters(emptyFilters),
        }}
      />
    );

  const sheetOpen =
    sidebarOpen || (infoOpen && (viewerId !== null || !wideLayout()));
  const gridProps = {
    columnWidth,
    selected: selectedSet,
    focusId,
    empty: emptyMessage,
    onSelect: select,
    onClearSelection: clearSelection,
    onOpen: (id: string) => {
      if (place.type !== "trash") setViewerId(id);
    },
    onContextMenu: openMenu,
  };

  return (
    <>
      {/* 아래 시트가 열리면 뒤 화면이 0.97배로 물러난다(tastepin 드로어). */}
      <motion.div
        inert={finder !== null || comparing !== null}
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
            <img
              src="/stillfold-mark.png"
              alt=""
              className="size-6 object-contain"
            />
            <span className="text-[14px] font-[650]">Stillfold</span>
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] leading-tight font-[650]">
              {placeLabel(place)}
            </h1>
            {/* 달 머리글과 같은 꼴(사진 4, 동영상 1)로 쓰고 없는 형식은 빼서 휴지통에 "동영상 0개, GIF 0개"가 남지 않게 한다. */}
            <p className="truncate text-[13px] leading-tight text-[var(--muted)]">
              {kindSummary(counts) || "항목 없음"}
              {ordered.length !== placeItems.length &&
                ` (전체 ${placeItems.length}개 중)`}
            </p>
          </div>
          {place.type === "trash" && placeItems.length > 0 && (
            <TwoStepButton
              label="휴지통 비우기"
              armedLabel="정말 비우기"
              onConfirm={() => deleteForever(placeItems.map((item) => item.id))}
            />
          )}
          <label className="flex h-8 w-[min(260px,38vw)] items-center gap-2 rounded-md bg-[var(--hover)] px-2.5 text-[var(--muted)] focus-within:ring-2 focus-within:ring-[var(--accent)]">
            <SearchIcon size={16} />
            <input
              type="search"
              aria-label="이름, 태그, 메모 검색"
              placeholder="이름, 태그, 메모"
              value={filters.query}
              onChange={(event) =>
                setFilters({ ...filters, query: event.target.value })
              }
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
            <Sidebar {...sidebarProps} />
          </aside>

          <main
            className="relative flex min-w-0 flex-1 flex-col"
            aria-label={`${placeLabel(place)} 격자`}
          >
            <FilterBar
              filters={filters}
              onFilters={changeFilters}
              placeItems={placeItems}
              tags={tags}
              sort={
                place.type === "trash" || filters.query.trim() ? null : sort
              }
              onSort={chooseSort}
              columnWidth={columnWidth}
              onColumnWidth={setColumnWidth}
            />
            {tabs.map((tab) => (
              <Activity
                key={tab.kind ?? "all"}
                mode={kind === tab.kind ? "visible" : "hidden"}
              >
                <Grid {...gridProps} groups={tab.groups} />
              </Activity>
            ))}
            <SelectionBar
              onCompare={
                canCompare(visibleSelection)
                  ? () => openCompare(visibleSelection)
                  : undefined
              }
              count={visibleSelection.length}
              allFavorite={visibleSelection.every((item) => item.favorite)}
              inTrash={place.type === "trash"}
              onFavorite={() =>
                dispatch({
                  type: "toggleFavorite",
                  ids: visibleSelection.map((item) => item.id),
                })
              }
              onTrash={() => trash(visibleSelection.map((item) => item.id))}
              onRestore={() => restore(visibleSelection.map((item) => item.id))}
              folders={destinations}
              targets={visibleSelection}
              onMove={(folder) =>
                moveTo(
                  visibleSelection.map((item) => item.id),
                  folder,
                )
              }
              onClear={clearSelection}
            />
          </main>

          {infoOpen && !viewerId && (
            <aside
              className="hidden w-[288px] shrink-0 overflow-y-auto bg-[var(--panel)] thin-scroll lg:block"
              aria-label="정보"
            >
              {infoPanel}
            </aside>
          )}
        </div>
      </motion.div>

      {/* 좁은 화면에서는 목록과 정보 패널을 옆에서 밀려 나오는 서랍으로 띄운다. */}
      <AnimatePresence>
        {sidebarOpen && (
          <Sheet
            onClose={() => setSidebarOpen(false)}
            label="보관함 목록"
            className="md:hidden"
          >
            <Sidebar {...sidebarProps} />
          </Sheet>
        )}
        {/* 크게 보기 중에는 md 이상에서 옆 패널을 쓰므로 그보다 좁을 때만 서랍을 크게 보기 위로 띄운다. */}
        {infoOpen && !finder && !comparing && (
          <Sheet
            onClose={() => setInfoOpen(false)}
            label="정보"
            raised={Boolean(viewerId)}
            className={viewerId ? "md:hidden" : "lg:hidden"}
          >
            {infoPanel}
          </Sheet>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {viewerId && viewerIndex >= 0 && (
          <div data-viewer-layer="" className="fixed inset-0 z-30 flex">
            <div className="min-w-0 flex-1">
              <Viewer
                onEdit={(item) => externalAction(item, true)}
                items={ordered}
                index={viewerIndex}
                onIndex={(index) => {
                  setViewerId(orderedIds[index]);
                  setFocusId(orderedIds[index]);
                  setSelected([orderedIds[index]]);
                  setAnchor(orderedIds[index]);
                }}
                onClose={() => setViewerId(null)}
                onFavorite={(id) =>
                  dispatch({ type: "toggleFavorite", ids: [id] })
                }
                onTrash={(id) => trash([id])}
                infoOpen={infoOpen}
                onToggleInfo={() => setInfoOpen((open) => !open)}
              />
            </div>
            {infoOpen && (
              <aside
                className="hidden w-[288px] shrink-0 overflow-y-auto bg-[var(--panel)] thin-scroll md:block"
                aria-label="정보"
              >
                {infoPanel}
              </aside>
            )}
          </div>
        )}
      </AnimatePresence>

      {comparing && (
        <Compare items={comparing} onClose={() => setCompareIds([])} />
      )}

      {finder && (
        <div className="fixed inset-0 z-50">
          <Viewer
            onEdit={(item) => externalAction(item, true)}
            key={finder.request}
            items={finder.items}
            index={finder.index}
            onIndex={(index) => setFinder({ ...finder, index })}
            onClose={() => setFinder(null)}
          />
        </div>
      )}

      {menu && menuTargets.length > 0 && (
        <ContextMenu
          menu={menu}
          targets={menuTargets}
          onCompare={
            canCompare(menuTargets) ? () => openCompare(menuTargets) : undefined
          }
          onEdit={
            menuTargets.length === 1 && canEdit(menuTargets[0])
              ? () => externalAction(menuTargets[0], true)
              : undefined
          }
          onReveal={
            menuTargets.length === 1
              ? () => externalAction(menuTargets[0], false)
              : undefined
          }
          onCopy={() =>
            navigator.clipboard
              .writeText(
                menuTargets
                  .map((item) => item.trashedPath ?? item.path)
                  .join("\n"),
              )
              .then(() => showToast(`${menuTargets.length}개의 경로 복사 완료`))
              .catch((e) => showToast(String(e)))
          }
          sort={place.type === "trash" || filters.query.trim() ? null : sort}
          onClose={() => setMenu(null)}
          onOpen={() => setViewerId(menu.ids[0])}
          onSort={chooseSort}
          onFavorite={() => dispatch({ type: "toggleFavorite", ids: menu.ids })}
          onColorTag={(colorTag) =>
            dispatch({ type: "patch", ids: menu.ids, patch: { colorTag } })
          }
          onRating={(rating) =>
            dispatch({ type: "patch", ids: menu.ids, patch: { rating } })
          }
          folders={destinations}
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

function EmptyState({
  title,
  action,
}: {
  title: string;
  action?: { label: string; run: () => void };
}) {
  return (
    <div className="flex max-w-xs flex-col items-center gap-2 text-center">
      <p className="text-[15px] font-[650]">{title}</p>
      {action && (
        <button
          type="button"
          onClick={action.run}
          className="mt-2 h-8 rounded-md border border-[var(--line)] px-3 hover:bg-[var(--hover)]"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

// 지우기는 같은 자리를 3초 안에 한 번 더 눌러야 실행한다(tastepin 삭제 확인: 제자리 두 번, 빨간 면).
function TwoStepButton({
  label,
  armedLabel,
  onConfirm,
}: {
  label: string;
  armedLabel: string;
  onConfirm: () => void;
}) {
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
        armed
          ? "bg-[#d8383e] font-[650] text-white"
          : "text-[#d8383e] hover:bg-[var(--hover)] dark:text-[#ff6b70]"
      }`}
    >
      <TrashIcon size={16} />
      {armed ? armedLabel : label}
    </motion.button>
  );
}

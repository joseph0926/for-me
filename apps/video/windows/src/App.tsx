import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";

import { api, pickFolders, pickVideo, player, type Folder, type FolderView, type PlayerState, type Video } from "./api";
import { Button } from "./components/Button";
import { ContextMenu, type MenuAt } from "./components/Menu";
import { DetailPage } from "./components/DetailPage";
import { FolderPage, HomePage } from "./components/Pages";
import { PlayerScreen } from "./components/PlayerScreen";
import { Sidebar } from "./components/Sidebar";
import { maxToasts, Toasts, type Toast } from "./components/Toasts";
import { samePath } from "./format";
import { LibraryContext, reasonText, useLoaded, type LibraryActions } from "./library";

type Place = { kind: "home" } | { kind: "folder"; path: string } | { kind: "detail"; path: string };

const isInside = (path: string, folder: string) => samePath(path, folder) || path.toLowerCase().startsWith(`${folder.toLowerCase().replace(/\\$/, "")}\\`);

// 등록한 폴더에서 지금 폴더의 바로 위까지. 등록한 폴더 밖이면 비어 있다.
function parentsOf(path: string, root: Folder | undefined) {
  if (!root) return [];
  const base = root.path.replace(/\\$/, "");
  const parents: { path: string; name: string }[] = [];
  let at = base;
  let name = root.name;
  for (const part of path.slice(base.length).split("\\").filter(Boolean)) {
    parents.push({ path: at === base ? root.path : at, name });
    at = `${at}\\${part}`;
    name = part;
  }
  return parents;
}

// 목록을 먼저 보이고, 본 적 없는 영상의 길이는 뒤에서 읽어 채운다.
const durations = new Map<string, number>();
const durationKey = (video: Video) => `${video.path}|${video.file?.modifiedMs}|${video.file?.bytes}`;

async function loadFolder(path: string, onDurations: () => void): Promise<FolderView> {
  const view = await api.loadFolder(path);
  const unknown = view.videos.filter((video) => video.durationMs === 0 && !durations.has(durationKey(video)));
  if (unknown.length > 0) {
    void api.readDurations(unknown.map((video) => video.path)).then((read) => {
      unknown.forEach((video, index) => durations.set(durationKey(video), read[index] ?? 0));
      onDurations();
    });
  }
  return { ...view, videos: view.videos.map((video) => ({ ...video, durationMs: video.durationMs || (durations.get(durationKey(video)) ?? 0) })) };
}

export function App() {
  // 마지막 항목이 지금 화면이다. 뒤로 가면 하나씩 뺀다.
  const [trail, setTrail] = useState<Place[]>([{ kind: "home" }]);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [menu, setMenu] = useState<(MenuAt & { id: number }) | null>(null);
  const [playback, setPlayback] = useState<PlayerState | null>(null);
  const [positionMs, setPositionMs] = useState(0);
  const [subtitleText, setSubtitleText] = useState("");
  const [dropHint, setDropHint] = useState<string | null>(null);

  const refresh = useCallback(() => setVersion((count) => count + 1), []);
  const place = trail[trail.length - 1];
  const session = playback?.session ?? null;
  const { data: home } = useLoaded("home", version, api.loadHome);
  const folder = useLoaded(
    place.kind === "folder" ? `folder:${place.path}` : "folder:",
    version,
    () => (place.kind === "folder" ? loadFolder(place.path, refresh) : Promise.resolve(null)),
  );

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((toast) => toast.id !== id)), []);
  const notify = useCallback((message: string, undo?: () => void) => {
    // 되돌리기는 마지막 것만 할 수 있어 앞의 되돌리기 알림은 거둔다.
    setToasts((all) => [...all.filter((toast) => !undo || !toast.undo), { id: performance.now(), message, undo }].slice(-maxToasts));
  }, []);
  const guard = useCallback(async <T,>(work: Promise<T>): Promise<T | undefined> => {
    try {
      return await work;
    } catch (error) {
      notify(String(error));
      return undefined;
    }
  }, [notify]);

  const actions = useMemo<LibraryActions>(() => {
    const undo = async () => {
      const failed = await guard(api.undoRemoval());
      refresh();
      if (failed && failed.length > 0) notify(`${failed.length}편을 되돌리지 못했어요. Windows 휴지통에서 복원해 주세요`);
    };
    return {
      play: (path, fromStart) => void guard(player.open(path, fromStart)),
      showDetail: (path) => setTrail((all) => [...all, { kind: "detail", path }]),
      reveal: (path) => void guard(api.reveal(path)),
      openMenu: (at, items) => setMenu({ ...at, items, id: performance.now() }),
      notify,
      removeRecords: async (videos) => {
        await guard(api.removeRecords(videos.map((video) => video.path)).then(() => {
          notify(videos.length > 1 ? `기록 ${videos.length}편을 지웠어요. 파일은 남아 있어요` : "기록을 지웠어요. 파일은 남아 있어요", undo);
        }));
        refresh();
      },
      trash: async (videos) => {
        const result = await guard(api.deleteVideos(videos));
        refresh();
        if (!result) return videos.map((video) => ({ path: video.path, reason: "failed" }));
        if (result.moved.length > 0) {
          notify(videos.length > 1 ? `${result.moved.length}편을 휴지통으로 보냈어요` : "휴지통으로 보냈어요", undo);
        }
        if (result.failed.length > 0 && result.moved.length > 0) {
          notify(`${result.failed.length}편은 옮기지 못했어요. ${reasonText[result.failed[0].reason]}`);
          return [];
        }
        return [...result.blocked, ...result.failed];
      },
    };
  }, [guard, notify, refresh]);

  const go = (next: Place) => setTrail([{ kind: "home" }, ...(next.kind === "home" ? [] : [next])]);
  const back = () => setTrail((all) => (all.length > 1 ? all.slice(0, -1) : all));
  const openFile = async () => {
    const path = await pickVideo();
    if (path) actions.play(path);
  };
  const addFolders = async (paths: string[]) => {
    const added = await guard(api.addFolders(paths));
    if (added === undefined) return;
    refresh();
    if (added === 0) notify("이미 있는 폴더예요");
    if (paths.length === 1) go({ kind: "folder", path: paths[0] });
  };
  const pickAndAdd = async () => {
    const paths = await pickFolders();
    if (paths && paths.length > 0) await addFolders(paths);
  };
  const removeFolder = async (target: Folder) => {
    await guard(api.removeFolder(target.path));
    if (place.kind !== "home") go({ kind: "home" });
    refresh();
    notify(`${target.name} 폴더를 뺐어요. 파일과 기록은 남아 있어요`);
  };

  const onDrop = useEffectEvent(async (paths: string[]) => {
    const dropped = await api.sortDropped(paths);
    if (dropped.video) actions.play(dropped.video);
    else if (dropped.subtitle && session) void player.loadSubtitle(dropped.subtitle);
    else if (dropped.folders.length > 0 && !session) await addFolders(dropped.folders);
  });
  const onDragEnter = useEffectEvent(async (paths: string[]) => {
    const dropped = await api.sortDropped(paths);
    if (dropped.video) return "놓으면 바로 재생해요";
    if (dropped.subtitle && session) return "놓으면 자막으로 써요";
    if (dropped.folders.length > 0 && !session) return "놓으면 폴더를 더해요";
    return "여기서 열 수 없는 파일이에요";
  });
  const onStarted = useEffectEvent((path: string) => actions.play(path));
  const onWarning = useEffectEvent((message: string) => notify(message));
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (session) return;
    const typing = event.target instanceof HTMLInputElement;
    if ((event.altKey && event.key === "ArrowLeft") || event.key === "BrowserBack" || (event.key === "Backspace" && !typing) || (event.key === "Escape" && place.kind === "detail")) {
      event.preventDefault();
      back();
    }
    if (event.ctrlKey && event.key.toLowerCase() === "o") {
      event.preventDefault();
      void openFile();
    }
    if (event.key === "F5" || (event.ctrlKey && event.key.toLowerCase() === "r")) {
      event.preventDefault();
      refresh();
    }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !typing) moveInList(event);
  });
  const onMouseBack = useEffectEvent((event: MouseEvent) => {
    if (event.button === 3 && !session) back();
  });

  useEffect(() => {
    let dragTicket = 0;
    const stops = [
      listen<PlayerState>("player:state", ({ payload }) => {
        setPlayback(payload);
        if (payload.session) setPositionMs(payload.session.positionMs);
      }),
      listen<number>("player:time", ({ payload }) => setPositionMs(payload)),
      listen<string>("player:subtitle", ({ payload }) => setSubtitleText(payload)),
      listen<string>("app:warning", ({ payload }) => onWarning(payload)),
      listen<string>("open:file", ({ payload }) => onStarted(payload)),
      getCurrentWebview().onDragDropEvent(async ({ payload }) => {
        if (payload.type === "over") return;
        dragTicket += 1;
        const ticket = dragTicket;
        if (payload.type === "enter") {
          const hint = await onDragEnter(payload.paths);
          // 판단하는 사이 놓았거나 나갔으면 안내를 띄우지 않는다.
          if (ticket === dragTicket) setDropHint(hint);
          return;
        }
        setDropHint(null);
        if (payload.type === "drop") await onDrop(payload.paths);
      }),
      // 탐색기에서 바꾼 파일이 돌아왔을 때 바로 보이게 한다.
      getCurrentWindow().onFocusChanged(({ payload: focused }) => focused && refresh()),
    ];
    // 받을 준비가 된 뒤에 시작 정보를 가져온다. 먼저 가져오면 첫 재생 상태를 놓칠 수 있다.
    void Promise.all(stops).then(async () => {
      setPlayback(await player.state());
      const startup = await api.takeStartup();
      startup.warnings.forEach(onWarning);
      if (startup.opened) onStarted(startup.opened);
    });
    const keep = (event: Event) => event.preventDefault();
    window.addEventListener("keydown", onKey);
    window.addEventListener("mouseup", onMouseBack);
    window.addEventListener("contextmenu", keep);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mouseup", onMouseBack);
      window.removeEventListener("contextmenu", keep);
      for (const stop of stops) void stop.then((off) => off());
    };
  }, [refresh]);

  const title = session?.title;
  useEffect(() => {
    void getCurrentWindow().setTitle(title ? `${title} - 장면` : "장면");
  }, [title]);

  const closePlayer = async () => {
    const played = session?.path;
    await player.close();
    refresh();
    // 다음 영상으로 넘어갔으면 마지막에 본 영상의 줄로 돌아간다.
    requestAnimationFrame(() => {
      if (played) document.querySelector<HTMLElement>(`[data-path="${CSS.escape(played)}"]`)?.focus();
    });
  };

  const folders = home?.folders ?? [];
  // 겹쳐 등록했으면 더 가까운 폴더를 고른다.
  const rootOf = (path: string) => folders.filter((item) => isInside(path, item.path)).sort((a, b) => b.path.length - a.path.length)[0];
  const lastFolder = trail.findLast((item) => item.kind === "folder");
  const root = lastFolder ? rootOf(lastFolder.path) : undefined;

  return (
    <LibraryContext value={actions}>
      <div inert={session !== null} style={{ visibility: session ? "hidden" : "visible" }} className="relative flex h-full bg-surface">
        <Sidebar
          folders={folders}
          sort={home?.sort ?? "added"}
          current={lastFolder ? (root?.path ?? lastFolder.path) : null}
          onHome={() => go({ kind: "home" })}
          onFolder={(path) => go({ kind: "folder", path })}
          onAdd={() => void pickAndAdd()}
          onSort={async (sort) => { await guard(api.setFolderSort(sort)); refresh(); }}
          onMenu={actions.openMenu}
          onRemove={(target) => void removeFolder(target)}
          onReveal={actions.reveal}
        />
        <main className="relative min-w-0 flex-1">
          {place.kind === "home" && home && <HomePage home={home} onOpenFile={() => void openFile()} onAddFolder={() => void pickAndAdd()} />}
          {place.kind === "folder" && folder.data && (
            <FolderPage
              path={place.path}
              view={folder.data}
              parents={parentsOf(place.path, root)}
              onFolder={(path) => setTrail((all) => {
                const at = all.findIndex((item) => item.kind === "folder" && samePath(item.path, path));
                return at >= 0 ? all.slice(0, at + 1) : [...all, { kind: "folder", path }];
              })}
              menu={[
                { label: "탐색기에서 보기", onSelect: () => actions.reveal(place.path) },
                ...(root && samePath(root.path, place.path) ? [{ label: "폴더 빼기", onSelect: () => void removeFolder(root) }] : []),
              ]}
            />
          )}
          {place.kind === "folder" && folder.error && (
            <div className="grid h-full place-items-center p-8">
              <div className="max-w-[520px]">
                <h1 className="text-[21px] font-[650]">{folder.error === "denied" ? "폴더를 볼 권한이 없어요" : "폴더를 열 수 없어요"}</h1>
                <p className="mt-2">폴더를 옮겼거나 지웠을 수 있어요. 외장 드라이브라면 연결한 뒤 다시 시도해 주세요.</p>
                <p className="mt-3 text-[13px] text-muted [overflow-wrap:anywhere]">{place.path}</p>
                <div className="mt-6 flex gap-2">
                  <Button primary onClick={refresh}>다시 시도</Button>
                  {root && samePath(root.path, place.path) && <Button onClick={() => void removeFolder(root)}>폴더 빼기</Button>}
                </div>
              </div>
            </div>
          )}
          {place.kind === "detail" && <DetailPage key={place.path} path={place.path} version={version} onBack={back} />}
        </main>
      </div>

      {playback && session && (
        <PlayerScreen state={playback} session={session} positionMs={positionMs} subtitleText={subtitleText} onClose={() => void closePlayer()} />
      )}
      {dropHint && (
        <div className="pointer-events-none fixed inset-3 z-[70] grid place-items-center rounded-md border-2 border-ink bg-surface/85 text-[21px] font-[650]">{dropHint}</div>
      )}
      <AnimatePresence>{menu && menu.items.length > 0 && <ContextMenu key={menu.id} menu={menu} onClose={() => setMenu(null)} />}</AnimatePresence>
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </LibraryContext>
  );
}

// 목록에서 위아래 화살표로 줄을 옮긴다.
function moveInList(event: KeyboardEvent) {
  const rows = Array.from(document.querySelectorAll<HTMLElement>("main li [data-path]"));
  if (rows.length === 0) return;
  const current = document.activeElement?.closest("li")?.querySelector<HTMLElement>("[data-path]");
  const at = current ? rows.indexOf(current) : -1;
  const next = at < 0 ? 0 : at + (event.key === "ArrowDown" ? 1 : -1);
  if (!rows[next]) return;
  event.preventDefault();
  rows[next].focus();
}

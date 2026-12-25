// 왼쪽 보관함과 폴더 목록. 줄마다 오른쪽 끝에 지금 들어 있는 개수를 붙인다(r3).
// 폴더는 사용자가 더한 보관함 폴더이고, 고른 폴더까지의 경로를 따라 단계마다 바로 아래 하위 폴더를 펼친다.
import { useEffect, useState, type ReactNode } from "react";

import { version } from "../../src-tauri/tauri.conf.json";
import type { FolderView } from "../backend";
import { folderLabel, itemsInPlace, samePlace, type MediaItem, type Place } from "../library";
import { ClockIcon, CloseIcon, EyeIcon, EyeOffIcon, FolderIcon, HeartIcon, ImportIcon, LibraryIcon, TrashIcon } from "./Icons";

interface SidebarProps {
  items: MediaItem[];
  folders: FolderView[];
  hiddenRoots: string[];
  place: Place;
  onPlace: (place: Place) => void;
  onAddFolder: () => void;
  onRemoveRoot: (root: string) => void;
  onToggleHidden: (root: string, hidden: boolean) => void;
}

// parent(보관함 폴더 기준 상대 경로, 보관함 폴더 자체는 "") 바로 아래 하위 폴더의 상대 경로.
// 하위 폴더만 있고 파일이 없는 폴더도 그 아래 파일의 경로에서 찾는다. 휴지통에 넣은 항목만 있는 폴더는 뺀다.
function childDirs(items: MediaItem[], root: string, parent: string): string[] {
  const prefix = parent === "" ? "" : `${parent}/`;
  const children = new Set<string>();
  for (const item of items) {
    if (item.root !== root || item.trashed || item.dir === parent || !item.dir.startsWith(prefix)) continue;
    children.add(prefix + item.dir.slice(prefix.length).split("/")[0]);
  }
  return [...children].sort((a, b) => folderLabel(a).localeCompare(folderLabel(b), "ko", { numeric: true }));
}

// 고른 폴더와 그 위의 폴더를 펼친다.
function isOnPath(place: Place, root: string, dir: string): boolean {
  if (place.type !== "folder" || place.root !== root) return false;
  return dir === "" || place.dir === dir || place.dir.startsWith(`${dir}/`);
}

// 하위 폴더 줄의 왼쪽 여백(px). 첫 단계는 보관함 폴더 이름 자리에 맞추고, 그 아래로 한 단계마다 더 들인다.
const indentPx = (depth: number) => 32 + (depth - 1) * 12;

export function Sidebar({ items, folders, hiddenRoots, place, onPlace, onAddFolder, onRemoveRoot, onToggleHidden }: SidebarProps) {
  const roots = folders.map((folder) => folder.path);
  // 보관함에서 빼기는 같은 자리를 3초 안에 한 번 더 눌러야 실행한다.
  const [armedRoot, setArmedRoot] = useState<string | null>(null);
  useEffect(() => {
    if (!armedRoot) return;
    const timer = window.setTimeout(() => setArmedRoot(null), 3000);
    return () => window.clearTimeout(timer);
  }, [armedRoot]);
  const count = (target: Place) => itemsInPlace(items, target, hiddenRoots).length;

  const row = (
    target: Place,
    icon: ReactNode,
    label: string,
    options: { depth?: number; trailing?: ReactNode; title?: string; hidden?: boolean } = {},
  ) => {
    const active = samePlace(place, target);
    const depth = options.depth ?? 0;
    return (
      <div key={`${label}-${target.type === "folder" ? `${target.root}|${target.dir}` : target.type}`} className="group relative">
        <button
          type="button"
          title={options.title}
          onClick={() => onPlace(target)}
          aria-current={active ? "page" : undefined}
          // 지금 보는 곳은 면과 굵기로, 올린 줄은 글자색만 바꾼다. 라이트에서 --hover와 --accent-soft가 거의 같은 회색이라
          // 둘 다 면을 깔면 마우스를 올린 줄이 고른 줄처럼 보였다(오늘의레퍼런스 갤러리 완성작의 다듬기).
          style={depth > 0 ? { paddingLeft: indentPx(depth) } : undefined}
          className={`flex h-8 w-full items-center gap-2.5 rounded-md text-left transition-colors ${depth > 0 ? "pr-2.5" : "px-2.5"} ${
            active ? "bg-[var(--accent-soft)] font-[650] text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
          } ${options.hidden ? "opacity-55" : ""}`}
        >
          <span className={active ? "text-[var(--accent)]" : ""}>{icon}</span>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {/* 숨긴 폴더는 개수 자리에 감은 눈이 늘 있으므로 개수를 비운다. */}
          <span
            className={`text-[13px] tabular-nums text-[var(--faint)] ${options.hidden ? "invisible" : options.trailing ? "group-hover:invisible" : ""}`}
          >
            {count(target).toLocaleString()}
          </span>
        </button>
        {options.trailing}
      </div>
    );
  };

  const removeButton = (root: string) => {
    const armed = armedRoot === root;
    return (
      <button
        type="button"
        aria-label={armed ? `${folderLabel(root)} 정말 빼기` : `${folderLabel(root)} 보관함에서 빼기`}
        title={armed ? "한 번 더 누르면 뺍니다. 파일은 지우지 않습니다" : "보관함에서 빼기"}
        onClick={() => {
          if (armed) {
            setArmedRoot(null);
            onRemoveRoot(root);
            return;
          }
          setArmedRoot(root);
        }}
        className={`grid h-6 place-items-center rounded px-1 text-[13px] ${
          armed ? "visible bg-[#d8383e] font-[650] text-white" : "invisible text-[var(--faint)] group-hover:visible hover:bg-[var(--hover)] hover:text-[var(--ink)]"
        }`}
      >
        {armed ? "빼기" : <CloseIcon size={13} />}
      </button>
    );
  };

  // 숨긴 폴더는 감은 눈을 늘 보여, 마우스를 올리지 않아도 숨긴 상태를 알 수 있게 한다.
  // 폴더가 하나뿐이면 숨길 까닭이 없으므로 이미 숨긴 폴더에만 단추를 둔다.
  const hideButton = (root: string, hidden: boolean) => {
    if (!hidden && roots.length < 2) return null;
    const label = folderLabel(root);
    return (
      <button
        type="button"
        aria-label={hidden ? `${label} 다시 보이기` : `${label} 숨기기`}
        aria-pressed={hidden}
        title={hidden ? "다시 보이기" : "모든 항목, 즐겨찾기, 최근 추가, 휴지통에서 숨기기"}
        onClick={() => onToggleHidden(root, !hidden)}
        className={`grid h-6 place-items-center rounded px-1 hover:bg-[var(--hover)] hover:text-[var(--ink)] ${
          hidden ? "visible text-[var(--muted)]" : "invisible text-[var(--faint)] group-hover:visible"
        }`}
      >
        {hidden ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
      </button>
    );
  };

  const subfolders = (root: string, parent: string, depth: number): ReactNode[] =>
    isOnPath(place, root, parent)
      ? childDirs(items, root, parent).flatMap((dir) => [
          row({ type: "folder", root, dir }, <FolderIcon size={15} />, folderLabel(dir), { depth, title: `${root}/${dir}` }),
          ...subfolders(root, dir, depth + 1),
        ])
      : [];

  return (
    <nav className="flex h-full flex-col gap-5 overflow-y-auto px-2.5 pt-3 pb-3 thin-scroll" aria-label="보관함">
      <div className="flex flex-col gap-0.5">
        <p className="px-2.5 pb-1 text-[13px] font-[650] text-[var(--faint)]">보관함</p>
        {row({ type: "all" }, <LibraryIcon size={17} />, "모든 항목")}
        {row({ type: "favorites" }, <HeartIcon size={17} />, "즐겨찾기")}
        {row({ type: "recent" }, <ClockIcon size={17} />, "최근 추가", { title: "지난 7일 안에 생긴 파일" })}
      </div>
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2 pr-1 pl-2.5">
          <p className="text-[13px] font-[650] text-[var(--faint)]">폴더</p>
          <button
            type="button"
            onClick={onAddFolder}
            title="Command나 Shift로 여러 폴더를 함께 고를 수 있습니다"
            className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--line)] px-2 text-[13px] text-[var(--ink)] hover:bg-[var(--hover)]"
          >
            <ImportIcon size={15} />
            폴더 추가
          </button>
        </div>
        {folders.map((folder) => {
          const root = folder.path;
          const hidden = hiddenRoots.includes(root);
          // 빼기를 한 번 누른 동안은 빨간 "빼기" 단추가 넓어지므로 눈 단추를 접는다.
          const trailing = (
            <div className="absolute top-1 right-1.5 flex items-center gap-0.5">
              {armedRoot !== root && hideButton(root, hidden)}
              {removeButton(root)}
            </div>
          );
          return [
            row({ type: "folder", root, dir: "" }, <FolderIcon size={17} />, folder.name, {
              title: folder.missing ?? (hidden ? `${root} (숨김)` : root),
              trailing,
              hidden,
            }),
            ...subfolders(root, "", 1),
          ];
        })}
      </div>
      {/* 휴지통은 보관함 묶음에서 빼 목록 맨 아래에 둔다(tastepin 지운 뒤 보관: 옆 목록 맨 아래). */}
      <div className="mt-auto">
        {row({ type: "trash" }, <TrashIcon size={17} />, "휴지통")}
        <p className="px-2.5 pt-3 text-xs text-[var(--muted)]">버전 {version}</p>
      </div>
    </nav>
  );
}

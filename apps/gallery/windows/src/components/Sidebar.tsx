// 왼쪽 보관함과 폴더 목록. 줄마다 오른쪽 끝에 지금 들어 있는 개수를 붙인다(r3).
// 폴더는 사용자가 더한 보관함 폴더이고, 고른 폴더 아래에 바로 아래 하위 폴더를 펼친다.
import { useEffect, useState, type ReactNode } from "react";

import { folderLabel, itemsInPlace, samePlace, type MediaItem, type Place } from "../library";
import { ClockIcon, CloseIcon, FolderIcon, HeartIcon, ImportIcon, LibraryIcon, TrashIcon } from "./Icons";

interface SidebarProps {
  items: MediaItem[];
  roots: string[];
  place: Place;
  onPlace: (place: Place) => void;
  onAddFolder: () => void;
  onRemoveRoot: (root: string) => void;
}

// 보관함 폴더 바로 아래의 하위 폴더 이름. 휴지통에 넣은 항목만 있는 폴더는 뺀다.
function childDirs(items: MediaItem[], root: string): string[] {
  const names = new Set<string>();
  for (const item of items) {
    if (item.root !== root || item.trashed || item.dir === "") continue;
    names.add(item.dir.split("\\")[0]);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
}

export function Sidebar({ items, roots, place, onPlace, onAddFolder, onRemoveRoot }: SidebarProps) {
  // 보관함에서 빼기는 같은 자리를 3초 안에 한 번 더 눌러야 실행한다.
  const [armedRoot, setArmedRoot] = useState<string | null>(null);
  useEffect(() => {
    if (!armedRoot) return;
    const timer = window.setTimeout(() => setArmedRoot(null), 3000);
    return () => window.clearTimeout(timer);
  }, [armedRoot]);
  const count = (target: Place) => itemsInPlace(items, target).length;

  const row = (target: Place, icon: ReactNode, label: string, options: { indent?: boolean; trailing?: ReactNode; title?: string } = {}) => {
    const active = samePlace(place, target);
    return (
      <div key={`${label}-${target.type === "folder" ? `${target.root}|${target.dir}` : target.type}`} className="group relative">
        <button
          type="button"
          title={options.title}
          onClick={() => onPlace(target)}
          aria-current={active ? "page" : undefined}
          // 지금 보는 곳은 면과 굵기로, 올린 줄은 글자색만 바꾼다. 라이트에서 --hover와 --accent-soft가 거의 같은 회색이라
          // 둘 다 면을 깔면 마우스를 올린 줄이 고른 줄처럼 보였다(오늘의레퍼런스 갤러리 완성작의 다듬기).
          className={`flex h-8 w-full items-center gap-2.5 rounded-md text-left transition-colors ${options.indent ? "pr-2.5 pl-8" : "px-2.5"} ${
            active ? "bg-[var(--accent-soft)] font-[650] text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
          }`}
        >
          <span className={active ? "text-[var(--accent)]" : ""}>{icon}</span>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span className={`text-[13px] tabular-nums text-[var(--faint)] ${options.trailing ? "group-hover:invisible" : ""}`}>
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
        className={`absolute top-1 right-1.5 grid h-6 place-items-center rounded px-1 text-[13px] ${
          armed ? "visible bg-[#d8383e] font-[650] text-white" : "invisible text-[var(--faint)] group-hover:visible hover:bg-[var(--hover)] hover:text-[var(--ink)]"
        }`}
      >
        {armed ? "빼기" : <CloseIcon size={13} />}
      </button>
    );
  };

  return (
    <nav className="flex h-full flex-col gap-5 overflow-y-auto px-2.5 pt-3 pb-3 thin-scroll" aria-label="보관함">
      <div className="flex flex-col gap-0.5">
        <p className="px-2.5 pb-1 text-[13px] font-[650] text-[var(--faint)]">보관함</p>
        {row({ type: "all" }, <LibraryIcon size={17} />, "모든 항목")}
        {row({ type: "favorites" }, <HeartIcon size={17} />, "즐겨찾기")}
        {row({ type: "recent" }, <ClockIcon size={17} />, "최근 추가", { title: "지난 7일 안에 생긴 파일" })}
      </div>
      <div className="flex flex-col gap-0.5">
        <p className="px-2.5 pb-1 text-[13px] font-[650] text-[var(--faint)]">폴더</p>
        {roots.map((root) => {
          const open = place.type === "folder" && place.root === root;
          return [
            row({ type: "folder", root, dir: "" }, <FolderIcon size={17} />, folderLabel(root), { title: root, trailing: removeButton(root) }),
            ...(open
              ? childDirs(items, root).map((dir) => row({ type: "folder", root, dir }, <FolderIcon size={15} />, dir, { indent: true, title: `${root}\\${dir}` }))
              : []),
          ];
        })}
      </div>
      {/* 휴지통은 보관함 묶음에서 빼 목록 맨 아래에 둔다(tastepin 지운 뒤 보관: 옆 목록 맨 아래). */}
      <div className="mt-auto flex flex-col gap-2">
        {row({ type: "trash" }, <TrashIcon size={17} />, "휴지통")}
        <button
          type="button"
          onClick={onAddFolder}
          className="flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-[var(--line)] text-[var(--ink)] hover:bg-[var(--hover)]"
        >
          <ImportIcon size={17} />
          폴더 추가
        </button>
      </div>
    </nav>
  );
}

import type { Folder, FolderSort } from "../api";
import { samePath } from "../format";
import { IconButton } from "./Button";
import { FolderIcon, HomeIcon, PlusIcon, SortIcon } from "./Icons";
import { Popover, type MenuItem } from "./Menu";

interface SidebarProps {
  folders: Folder[];
  sort: FolderSort;
  current: string | null; // 열린 폴더의 맨 위 폴더. 홈이면 null이다.
  onHome: () => void;
  onFolder: (path: string) => void;
  onAdd: () => void;
  onSort: (sort: FolderSort) => void;
  onMenu: (at: { x: number; y: number }, items: MenuItem[]) => void;
  onRemove: (folder: Folder) => void;
  onReveal: (path: string) => void;
}

export function Sidebar({ folders, sort, current, onHome, onFolder, onAdd, onSort, onMenu, onRemove, onReveal }: SidebarProps) {
  const look = (active: boolean) =>
    `flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-left text-[14px] hover:bg-hover focus-visible:outline-offset-[-2px] ${active ? "bg-hover font-semibold text-ink" : "text-muted hover:text-ink"}`;
  return (
    <nav aria-label="보관함" className="flex h-full w-60 shrink-0 flex-col px-3 pt-5 pb-3 max-[900px]:w-48">
      <button type="button" aria-current={current === null ? "page" : undefined} onClick={onHome} className={look(current === null)}>
        <HomeIcon size={18} />홈
      </button>
      <div className="mt-7 mb-1 flex items-center pl-3">
        <h2 className="flex-1 text-[14px] font-[650]">폴더</h2>
        {folders.length > 1 && (
          <Popover
            align="left"
            trigger={(props) => <IconButton label="폴더 정렬" {...props}><SortIcon size={17} /></IconButton>}
            items={[
              { label: "추가한 순", checked: sort === "added", onSelect: () => onSort("added") },
              { label: "이름순", checked: sort === "name", onSelect: () => onSort("name") },
            ]}
          />
        )}
        <IconButton label="폴더 추가" onClick={onAdd}><PlusIcon size={18} /></IconButton>
      </div>
      <ul className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {folders.map((folder) => {
          const active = current !== null && samePath(folder.path, current);
          return (
            <li key={folder.path}>
              <button
                type="button"
                title={folder.path}
                aria-current={active ? "page" : undefined}
                onClick={() => onFolder(folder.path)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onMenu({ x: event.clientX, y: event.clientY }, [
                    ...(folder.available ? [{ label: "탐색기에서 보기", onSelect: () => onReveal(folder.path) }] : []),
                    { label: "폴더 빼기", onSelect: () => onRemove(folder) },
                  ]);
                }}
                className={look(active)}
              >
                <FolderIcon size={18} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                {!folder.available && <span className="text-[13px] font-normal text-error">없음</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

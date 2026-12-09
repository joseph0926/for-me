import { sortEntries, type SortPreference } from "../../../shared/sort";
// 오른쪽 클릭 메뉴(r5): 열기, 정렬 하위 메뉴, 즐겨찾기, 색 태그, 별점, 폴더로 옮기기, 탐색기에서 보기와 경로 복사, 휴지통.
import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { canEditInScreenNote } from "../api";
import { canCompare, colorTags, parentDir, type ColorTag, type FolderChoice, type MediaItem } from "../library";
import { colorTagHex, colorTagLabels } from "./colorTags";
import { ChevronRight, StarIcon } from "./Icons";
import { MenuList } from "./MenuList";

export interface MenuState {
  x: number;
  y: number;
  ids: string[];
}

interface ContextMenuProps {
  menu: MenuState;
  targets: MediaItem[];
  sort: SortPreference | null;
  onClose: () => void;
  onOpen: () => void;
  onSort: (key: SortPreference) => void;
  onFavorite: () => void;
  onColorTag: (tag: ColorTag | null) => void;
  onRating: (rating: number) => void;
  onReveal: () => void;
  onCopyPath: () => void;
  onEditInScreenNote: () => void;
  onCompare: () => void;
  folders: FolderChoice[];
  onMove: (dest: string) => void;
  onMoveElsewhere: () => void;
  onTrash: () => void;
  onRestore: () => void;
  onDeleteForever: () => void;
}

const menuWidth = 224;
const submenuWidth = 180;
// 원본을 Windows 휴지통으로 옮기기는 같은 자리를 3초 안에 한 번 더 눌러야 실행한다(tastepin 삭제 확인).
const confirmWindowMs = 3000;

export function ContextMenu(props: ContextMenuProps) {
  const { menu, targets, onClose } = props;
  const root = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: menu.x, top: menu.y });
  const [submenu, setSubmenu] = useState<"sort" | "move" | null>(null);
  const [armed, setArmed] = useState(false);

  // 화면 오른쪽이나 아래에 닿으면 메뉴를 커서 반대쪽으로 붙인다.
  useLayoutEffect(() => {
    const rect = root.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      left: menu.x + rect.width > window.innerWidth - 8 ? Math.max(8, menu.x - rect.width) : menu.x,
      top: menu.y + rect.height > window.innerHeight - 8 ? Math.max(8, window.innerHeight - rect.height - 8) : menu.y,
    });
  }, [menu.x, menu.y]);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), confirmWindowMs);
    return () => window.clearTimeout(timer);
  }, [armed]);

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    const onBlur = () => onClose();
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onBlur);
    };
  }, [onClose]);

  const run = (action: () => void) => () => {
    action();
    onClose();
  };
  const inTrash = targets.every((item) => item.trashed);
  const allFavorite = targets.every((item) => item.favorite);
  const sharedRating = targets.every((item) => item.rating === targets[0].rating) ? targets[0].rating : -1;
  const sharedColor = targets.every((item) => item.colorTag === targets[0].colorTag) ? targets[0].colorTag : undefined;
  const opensRight = position.left + menuWidth + submenuWidth < window.innerWidth;

  return (
    <motion.div
      ref={root}
      role="menu"
      aria-label={targets.length > 1 ? `${targets.length}개 항목 메뉴` : `${targets[0].name} 메뉴`}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.14, ease: [0.215, 0.61, 0.355, 1] }}
      onContextMenu={(event) => event.preventDefault()}
      className="fixed z-50 origin-top-left rounded-md border border-[var(--line)] bg-[var(--raised)] p-1 shadow-[var(--shadow)]"
      style={{ ...position, width: menuWidth }}
    >
      {inTrash ? (
        <MenuList
          entries={[
            { key: "restore", label: "복원", onSelect: run(props.onRestore) },
            {
              key: "delete",
              danger: true,
              label: armed ? "정말 옮기기" : "Windows 휴지통으로",
              onSelect: armed ? run(props.onDeleteForever) : () => setArmed(true),
            },
          ]}
        />
      ) : (
        <>
          <div onPointerEnter={() => setSubmenu(null)}>
            <MenuList
              entries={[
                { key: "open", label: targets.length > 1 ? "첫 항목 크게 보기" : "크게 보기", hint: "Enter", onSelect: run(props.onOpen) },
                ...(canCompare(targets) ? [{ key: "compare", label: "두 이미지 비교", onSelect: run(props.onCompare) }] : []),
              ]}
            />
          </div>
          {props.sort && (
            <Sub label="정렬 기준" open={submenu === "sort"} onOpen={() => setSubmenu("sort")} right={opensRight}>
              <MenuList
                role="menuitemradio"
                entries={sortEntries(props.sort, next => {
                  props.onSort(next);
                  onClose();
                })}
              />
            </Sub>
          )}
          <Divider />
          <div onPointerEnter={() => setSubmenu(null)}>
            <MenuList
              entries={[{ key: "favorite", label: allFavorite ? "즐겨찾기 빼기" : "즐겨찾기", hint: "F", onSelect: run(props.onFavorite) }]}
            />
            <div className="px-2.5 pt-1.5 pb-1">
              <p className="pb-1.5 text-[13px] text-[var(--faint)]">색 태그</p>
              <div className="flex gap-2">
                {colorTags.map((tag) => (
                  <motion.button
                    key={tag}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sharedColor === tag}
                    aria-label={`${colorTagLabels[tag]} 색 태그`}
                    whileTap={{ scale: 0.95 }}
                    onClick={run(() => props.onColorTag(sharedColor === tag ? null : tag))}
                    className={`size-[18px] rounded-full ${sharedColor === tag ? "ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--raised)]" : ""}`}
                    style={{ background: colorTagHex[tag] }}
                  />
                ))}
              </div>
            </div>
            <div className="px-2.5 pt-1 pb-1.5">
              <p className="pb-1 text-[13px] text-[var(--faint)]">별점</p>
              <div className="flex">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sharedRating === star}
                    aria-label={`별 ${star}개`}
                    onClick={run(() => props.onRating(sharedRating === star ? 0 : star))}
                    className={`grid size-6 place-items-center ${star <= sharedRating ? "text-[#d99a26]" : "text-[var(--faint)] hover:text-[#d99a26]"}`}
                  >
                    <StarIcon size={16} filled={star <= sharedRating} />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <Divider />
          <Sub label="폴더로 옮기기" open={submenu === "move"} onOpen={() => setSubmenu("move")} right={opensRight}>
            <MoveEntries folders={props.folders} targets={targets} onMove={(dest) => run(() => props.onMove(dest))()} onElsewhere={run(props.onMoveElsewhere)} />
          </Sub>
          <div onPointerEnter={() => setSubmenu(null)}>
            <MenuList
              entries={[
                ...(targets.length === 1 && canEditInScreenNote(targets[0])
                  ? [{ key: "edit", label: "Screen Note로 편집", onSelect: run(props.onEditInScreenNote) }]
                  : []),
                ...(targets.length === 1 ? [{ key: "reveal", label: "탐색기에서 보기", onSelect: run(props.onReveal) }] : []),
                { key: "copy", label: targets.length > 1 ? `경로 ${targets.length}개 복사` : "경로 복사", onSelect: run(props.onCopyPath) },
              ]}
            />
            <Divider />
            <MenuList entries={[{ key: "trash", label: "휴지통으로 이동", hint: "Del", onSelect: run(props.onTrash) }]} />
          </div>
        </>
      )}
    </motion.div>
  );
}

function Sub({ label, open, onOpen, right, children }: { label: string; open: boolean; onOpen: () => void; right: boolean; children: ReactNode }) {
  return (
    <div className="relative" onPointerEnter={onOpen}>
      <button
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onOpen}
        className={`flex h-[30px] w-full items-center rounded-[4px] px-2.5 text-left text-[14px] ${open ? "bg-[var(--hover)]" : ""}`}
      >
        {label}
        <ChevronRight size={14} className="ml-auto" />
      </button>
      {open && (
        <motion.div
          role="menu"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.14, ease: [0.215, 0.61, 0.355, 1] }}
          className={`absolute -top-1 rounded-md border border-[var(--line)] bg-[var(--raised)] p-1 shadow-[var(--shadow)] ${
            right ? "left-full ml-1 origin-top-left" : "right-full mr-1 origin-top-right"
          }`}
          style={{ width: submenuWidth }}
        >
          {children}
        </motion.div>
      )}
    </div>
  );
}

// 오른쪽 클릭 메뉴와 일괄 작업 막대가 같은 목록을 쓴다. 고른 항목이 모두 이미 있는 폴더는 막는다.
export function MoveEntries({ folders, targets, onMove, onElsewhere }: { folders: FolderChoice[]; targets: MediaItem[]; onMove: (dest: string) => void; onElsewhere: () => void }) {
  const here = targets.length > 0 && targets.every((item) => parentDir(item) === parentDir(targets[0])) ? parentDir(targets[0]) : null;
  return (
    <>
      <div className="max-h-72 overflow-y-auto thin-scroll">
        <MenuList
          role="menuitemradio"
          entries={folders.map((folder) => ({
            key: folder.path,
            label: <span className="truncate">{folder.label}</span>,
            checked: folder.path === here,
            disabled: folder.path === here,
            onSelect: () => onMove(folder.path),
          }))}
        />
      </div>
      <Divider />
      <MenuList entries={[{ key: "elsewhere", label: "다른 폴더 고르기", onSelect: onElsewhere }]} />
    </>
  );
}

function Divider() {
  return <div className="mx-1 my-1 h-px bg-[var(--line)]" />;
}

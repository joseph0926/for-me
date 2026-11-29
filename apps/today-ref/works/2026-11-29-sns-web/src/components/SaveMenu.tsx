import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { CheckIcon, CloseIcon, PlusIcon } from "../icons";
import { easeOutCubic, sheet } from "../motion";
import { go } from "../router";
import { myCollections, useStore } from "../store";
import { buttonClass, useMedia, useToast } from "../ui";

type Open = (postId: string, anchor: HTMLElement) => void;

const SaveMenuContext = createContext<Open>(() => {});

export function useSaveMenu() {
  return useContext(SaveMenuContext);
}

interface Target {
  postId: string;
  // 버튼 위치. 넓은 화면에서 메뉴를 버튼 곁에 띄운다
  rect: DOMRect;
}

interface Flight {
  key: number;
  src: string;
  from: DOMRect;
  to: DOMRect;
}

const menuWidth = 320;

export function SaveMenuProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null);
  const open = useCallback<Open>((postId, anchor) => setTarget({ postId, rect: anchor.getBoundingClientRect() }), []);
  const close = useCallback(() => setTarget(null), []);

  return (
    <SaveMenuContext.Provider value={open}>
      {children}
      <AnimatePresence>{target && <SaveMenu key={target.postId} target={target} onClose={close} />}</AnimatePresence>
    </SaveMenuContext.Provider>
  );
}

function SaveMenu({ target, onClose }: { target: Target; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const wide = useMedia("(min-width: 640px)");
  const post = state.posts.find((item) => item.id === target.postId);
  const collections = myCollections(state);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [flight, setFlight] = useState<Flight | null>(null);
  // 마우스가 가리키는 행. 옅은 면 하나가 이 행으로 따라 움직인다
  const [hovered, setHovered] = useState<string | null>(null);
  const preview = useRef<HTMLImageElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onPointer = (event: PointerEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [onClose]);

  if (!post) return null;
  const cover = post.photos[0];

  // 담으면 위의 작은 사진이 고른 모음 행으로 날아가 앉는다
  const flyTo = (row: HTMLElement) => {
    const from = preview.current?.getBoundingClientRect();
    const slot = row.querySelector("[data-slot]")?.getBoundingClientRect();
    if (from && slot) setFlight({ key: Date.now(), src: cover.src, from, to: slot });
  };

  const toggle = (collectionId: string, collectionName: string, row: HTMLElement) => {
    const had = collections.find((collection) => collection.id === collectionId)?.postIds.includes(post.id);
    if (!had) flyTo(row);
    dispatch({ type: "toggleSave", postId: post.id, collectionId });
    toast(had ? `'${collectionName}'에서 뺐어요` : `'${collectionName}'에 담았어요`, {
      label: "보기",
      run: () => go({ name: "collection", id: collectionId }),
    });
  };

  const create = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = `c-${Date.now()}`;
    dispatch({ type: "createCollection", id, name: trimmed, postId: post.id });
    toast(`새 모음 '${trimmed}'에 담았어요`, { label: "보기", run: () => go({ name: "collection", id }) });
    onClose();
  };

  // 넓은 화면은 버튼 아래(공간이 없으면 위), 좁은 화면은 아래에서 올라오는 시트
  const below = window.innerHeight - target.rect.bottom > 420;
  const left = Math.min(Math.max(12, target.rect.right - menuWidth), window.innerWidth - menuWidth - 12);
  const popover = below ? { top: target.rect.bottom + 8, left } : { bottom: window.innerHeight - target.rect.top + 8, left };

  return (
    <>
      {!wide && (
        <motion.div
          className="fixed inset-0 z-40 bg-black/[0.18]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={sheet}
        />
      )}
      <motion.div
        ref={panel}
        role="dialog"
        aria-label="모음에 담기"
        className={
          wide
            ? "fixed z-50 w-[320px] overflow-hidden rounded-work bg-raised shadow-[var(--shadow)]"
            : "fixed inset-x-0 bottom-0 z-50 overflow-hidden rounded-t-work bg-raised pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow)]"
        }
        style={wide ? { ...popover, transformOrigin: below ? "top right" : "bottom right" } : undefined}
        initial={wide ? { opacity: 0, scale: 0.96 } : { y: "100%" }}
        animate={wide ? { opacity: 1, scale: 1 } : { y: 0 }}
        exit={wide ? { opacity: 0, scale: 0.96 } : { y: "100%" }}
        transition={wide ? { duration: 0.14, ease: easeOutCubic } : sheet}
        onPointerLeave={() => setHovered(null)}
      >
        {!wide && <span aria-hidden="true" className="mx-auto mt-2 block h-1 w-10 rounded-full bg-line" />}
        <div className="flex items-center gap-3 px-4 pt-4 pb-3">
          <img ref={preview} src={cover.src} alt="" className="size-12 rounded-work object-cover" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">모음에 담기</p>
            <p className="truncate text-[14px] text-muted">{post.caption}</p>
          </div>
          <button onClick={onClose} className={buttonClass.icon} aria-label="닫기">
            <CloseIcon size={18} />
          </button>
        </div>

        <ul className="max-h-[300px] overflow-y-auto px-2 pb-2">
          {collections.map((collection) => {
            const has = collection.postIds.includes(post.id);
            const first = state.posts.find((item) => item.id === collection.postIds[0]);
            return (
              <li key={collection.id}>
                <button
                  onClick={(event) => toggle(collection.id, collection.name, event.currentTarget)}
                  onPointerEnter={() => setHovered(collection.id)}
                  className="relative flex w-full items-center gap-3 rounded-work px-2 py-2.5 text-left"
                  aria-pressed={has}
                >
                  {hovered === collection.id && (
                    <motion.span layoutId="save-hover" transition={{ duration: 0.12, ease: easeOutCubic }} className="absolute inset-0 rounded-work bg-sunken" />
                  )}
                  <span data-slot className="relative size-10 shrink-0 overflow-hidden rounded-work bg-sunken">
                    {first && (
                      <motion.img
                        key={first.id}
                        src={first.photos[0].src}
                        alt=""
                        className="size-full object-cover"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.2, delay: first.id === post.id ? 0.32 : 0 }}
                      />
                    )}
                  </span>
                  <span className="relative min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{collection.name}</span>
                    <span className="num block text-[14px] text-muted">{collection.postIds.length}개</span>
                  </span>
                  <span
                    className={`relative grid size-7 place-items-center rounded-work transition-colors ${has ? "bg-accent text-accent-ink" : "border border-line text-transparent"}`}
                  >
                    <CheckIcon size={16} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="border-t border-line p-3">
          {naming ? (
            <form onSubmit={create} className="flex gap-2">
              <input
                autoFocus
                value={name}
                maxLength={30}
                onChange={(event) => setName(event.target.value)}
                placeholder="모음 이름"
                className="h-11 min-w-0 flex-1 rounded-work border border-line bg-surface px-3 text-[15px] focus:border-ink"
              />
              <button type="submit" className={buttonClass.primary} disabled={!name.trim()}>
                만들기
              </button>
            </form>
          ) : (
            <button onClick={() => setNaming(true)} className="flex h-11 w-full items-center gap-2 rounded-work px-2 text-[15px] font-semibold hover:bg-sunken">
              <PlusIcon size={18} /> 새 모음
            </button>
          )}
        </div>
      </motion.div>

      <AnimatePresence>
        {flight && (
          <motion.img
            key={flight.key}
            src={flight.src}
            alt=""
            className="pointer-events-none fixed z-[60] rounded-work object-cover shadow-[var(--shadow)]"
            style={{ left: flight.from.left, top: flight.from.top, width: flight.from.width, height: flight.from.height }}
            initial={{ x: 0, y: 0, scale: 1 }}
            animate={{
              x: flight.to.left - flight.from.left + (flight.to.width - flight.from.width) / 2,
              y: flight.to.top - flight.from.top + (flight.to.height - flight.from.height) / 2,
              scale: flight.to.width / flight.from.width,
            }}
            transition={{ duration: 0.34, ease: easeOutCubic }}
            onAnimationComplete={() => setFlight(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

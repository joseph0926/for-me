import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useRef, useState, type FormEvent, type ReactNode } from "react";

import { CheckIcon, CloseIcon, PlusIcon } from "../icons";
import { easeOutCubic, sheet } from "../motion";
import { go } from "../router";
import { myCollections, useStore } from "../store";
import { buttonClass, useToast } from "../ui";
import { Sheet } from "./Sheet";

const SaveSheetContext = createContext<(postId: string) => void>(() => {});

export function useSaveSheet() {
  return useContext(SaveSheetContext);
}

export function SaveSheetProvider({ children }: { children: ReactNode }) {
  const [postId, setPostId] = useState<string | null>(null);
  const close = useCallback(() => setPostId(null), []);

  return (
    <SaveSheetContext.Provider value={setPostId}>
      {/* 시트가 열리면 뒤 화면이 0.97배로 물러난다(tastepin 드로어 '뒤로 물러남'). 어두워지는 것은 시트의 덮개가 맡는다 */}
      <motion.div className="absolute inset-0 origin-center" animate={{ scale: postId ? 0.97 : 1 }} transition={sheet}>
        {children}
      </motion.div>
      <AnimatePresence>{postId && <SaveSheet key={postId} postId={postId} onClose={close} />}</AnimatePresence>
    </SaveSheetContext.Provider>
  );
}

interface Flight {
  key: number;
  src: string;
  from: DOMRect;
  to: DOMRect;
}

// 모음에 담기 시트. 모음을 누르면 위의 작은 사진이 그 모음 행으로 날아가 앉고, 다시 누르면 뺀다
function SaveSheet({ postId, onClose }: { postId: string; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const post = state.posts.find((item) => item.id === postId);
  const collections = myCollections(state);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [flight, setFlight] = useState<Flight | null>(null);
  // 마지막으로 담거나 뺀 모음. 시트가 열린 동안 알림을 띄우면 모음 행을 가려, 닫을 때 한 번만 알린다
  const [lastChange, setLastChange] = useState<{ id: string; name: string; added: boolean } | null>(null);
  const preview = useRef<HTMLImageElement>(null);
  const layer = useRef<HTMLDivElement>(null);

  if (!post) return null;
  const cover = post.photos[0];

  // 좌표는 시트를 담는 층 기준으로 바꾼다. 휴대폰 틀 안이라 화면 좌표를 그대로 쓰면 틀 밖으로 어긋난다
  const flyTo = (row: HTMLElement) => {
    const base = layer.current?.getBoundingClientRect();
    const from = preview.current?.getBoundingClientRect();
    const slot = row.querySelector("[data-slot]")?.getBoundingClientRect();
    if (!base || !from || !slot) return;
    const shift = (rect: DOMRect) => new DOMRect(rect.left - base.left, rect.top - base.top, rect.width, rect.height);
    setFlight({ key: Date.now(), src: cover.src, from: shift(from), to: shift(slot) });
  };

  const toggle = (collectionId: string, collectionName: string, row: HTMLElement) => {
    const had = collections.find((collection) => collection.id === collectionId)?.postIds.includes(post.id);
    if (!had) flyTo(row);
    dispatch({ type: "toggleSave", postId: post.id, collectionId });
    setLastChange({ id: collectionId, name: collectionName, added: !had });
  };

  const close = () => {
    if (lastChange) {
      const { id, name: changedName, added } = lastChange;
      toast(added ? `'${changedName}'에 담았어요` : `'${changedName}'에서 뺐어요`, { label: "보기", run: () => go({ name: "collection", id }) });
    }
    onClose();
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

  return (
    <Sheet
      label="모음에 담기"
      onClose={close}
      layer={layer}
      over={
        <AnimatePresence>
          {flight && (
            <motion.img
              key={flight.key}
              src={flight.src}
              alt=""
              className="pointer-events-none absolute z-[60] rounded-work object-cover shadow-[var(--shadow)]"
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
      }
      head={
        <div className="flex items-center gap-3 px-6 pt-3 pb-3">
          <img ref={preview} src={cover.src} alt="" draggable={false} className="size-12 rounded-work object-cover" />
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-[650]">모음에 담기</p>
            <p className="truncate text-[14px] text-muted">{post.caption}</p>
          </div>
          <button onClick={close} onPointerDown={(event) => event.stopPropagation()} className={buttonClass.icon} aria-label="닫기">
            <CloseIcon size={20} />
          </button>
        </div>
      }
    >
      <ul className="scroll-area min-h-0 flex-1 px-4 pb-2">
        {collections.map((collection) => {
          const has = collection.postIds.includes(post.id);
          const first = state.posts.find((item) => item.id === collection.postIds[0]);
          return (
            <li key={collection.id}>
              <button
                onClick={(event) => toggle(collection.id, collection.name, event.currentTarget)}
                className="flex w-full items-center gap-3 rounded-work px-2 py-2.5 text-left active:bg-sunken"
                aria-pressed={has}
              >
                <span data-slot className="relative size-12 shrink-0 overflow-hidden rounded-work bg-sunken">
                  {first && (
                    <motion.img
                      key={first.id}
                      src={first.photos[0].src}
                      alt=""
                      className="size-full object-cover"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      // 방금 담은 사진은 날아온 사진이 앉은 뒤에 보인다
                      transition={{ duration: 0.2, delay: first.id === post.id ? 0.32 : 0 }}
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">{collection.name}</span>
                  <span className="num block text-[14px] text-muted">{collection.postIds.length}개</span>
                </span>
                <span className={`grid size-7 place-items-center rounded-work transition-colors ${has ? "bg-accent text-accent-ink" : "border border-line text-transparent"}`}>
                  <CheckIcon size={16} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="shrink-0 px-4 pt-2 pb-4">
        {naming ? (
          <form onSubmit={create} className="flex gap-2">
            <input
              autoFocus
              value={name}
              maxLength={30}
              onChange={(event) => setName(event.target.value)}
              placeholder="모음 이름"
              aria-label="새 모음 이름"
              className="h-11 min-w-0 flex-1 rounded-work border border-line bg-surface px-3 text-[16px] focus:border-ink"
            />
            <button type="submit" className={buttonClass.primary} disabled={!name.trim()}>
              만들기
            </button>
          </form>
        ) : (
          <button onClick={() => setNaming(true)} className="flex h-11 w-full items-center gap-2 rounded-work px-2 text-[16px] font-semibold active:bg-sunken">
            <PlusIcon size={20} /> 새 모음
          </button>
        )}
      </div>

    </Sheet>
  );
}

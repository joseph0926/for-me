import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";

import { topics, type Photo, type TopicId } from "../data";
import { CloseIcon, ImageIcon } from "../icons";
import { enter, sheet, small } from "../motion";
import { buttonClass, PressButton, useMedia } from "../ui";

export interface Draft {
  photos: Photo[];
  caption: string;
  topic: TopicId | null;
}

export const emptyDraft: Draft = { photos: [], caption: "", topic: null };

const maxPhotos = 4;
const maxCaption = 300;
const maxBytes = 10 * 1024 * 1024;

// 사진 비율을 받아야 격자 칸 높이를 정할 수 있어 미리 읽는다
function readPhoto(file: File): Promise<Photo> {
  const src = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ src, ratio: image.naturalWidth / image.naturalHeight });
    image.onerror = () => {
      URL.revokeObjectURL(src);
      reject(new Error("사진을 열지 못했어요"));
    };
    image.src = src;
  });
}

export function Compose({
  open,
  draft,
  onDraft,
  onClose,
  onPublish,
}: {
  open: boolean;
  draft: Draft;
  onDraft: (draft: Draft) => void;
  onClose: () => void;
  onPublish: () => void;
}) {
  const wide = useMedia("(min-width: 640px)");
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={sheet}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="새 글 올리기"
            className={
              wide
                ? "fixed top-[8vh] left-1/2 z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 rounded-work bg-raised shadow-[var(--shadow)]"
                : "fixed inset-0 z-50 flex flex-col bg-raised"
            }
            initial={wide ? { opacity: 0, y: 24, filter: "blur(4px)" } : { y: "100%" }}
            animate={wide ? { opacity: 1, y: 0, filter: "blur(0px)" } : { y: 0 }}
            exit={wide ? { opacity: 0, y: 24, filter: "blur(4px)" } : { y: "100%" }}
            transition={sheet}
          >
            <ComposeBody draft={draft} onDraft={onDraft} onClose={onClose} onPublish={onPublish} />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function ComposeBody({
  draft,
  onDraft,
  onClose,
  onPublish,
}: {
  draft: Draft;
  onDraft: (draft: Draft) => void;
  onClose: () => void;
  onPublish: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const caption = useRef<HTMLTextAreaElement>(null);
  const over = draft.caption.length > maxCaption;
  const canPublish = draft.photos.length > 0 && !over;

  useEffect(() => {
    caption.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && canPublish) onPublish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPublish, canPublish]);

  const addFiles = async (files: File[]) => {
    const room = maxPhotos - draft.photos.length;
    const images = files.filter((file) => file.type.startsWith("image/"));
    const problems: string[] = [];
    if (images.length < files.length) problems.push("사진이 아닌 파일은 뺐어요");
    const withinSize = images.filter((file) => file.size <= maxBytes);
    if (withinSize.length < images.length) problems.push("10MB가 넘는 사진은 뺐어요");
    if (withinSize.length > room) problems.push(`사진은 ${maxPhotos}장까지예요`);
    // 한 장이 열리지 않아도 나머지 사진은 붙인다
    const results = await Promise.allSettled(withinSize.slice(0, room).map(readPhoto));
    const added = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    if (added.length < results.length) problems.push("열지 못한 사진이 있어요");
    setError(problems.length ? problems.join(". ") : null);
    if (added.length) onDraft({ ...draft, photos: [...draft.photos, ...added] });
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    void addFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void addFiles(Array.from(event.dataTransfer.files));
  };

  const remove = (index: number) => {
    URL.revokeObjectURL(draft.photos[index].src);
    onDraft({ ...draft, photos: draft.photos.filter((_, i) => i !== index) });
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onPaste={(event) => {
        const files = Array.from(event.clipboardData.files);
        if (files.length) void addFiles(files);
      }}
    >
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <button onClick={onClose} className={buttonClass.icon} aria-label="닫기">
          <CloseIcon />
        </button>
        <p className="flex-1 text-[17px] font-[650]">새 글</p>
        <PressButton onClick={onPublish} disabled={!canPublish} className={buttonClass.primary}>
          올리기
        </PressButton>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-2 pb-5">
        <div className={`flex gap-2 overflow-x-auto rounded-work transition-colors ${dragging ? "bg-[color-mix(in_oklab,var(--accent)_22%,transparent)] outline-1 outline-dashed outline-ink" : ""}`}>
          <AnimatePresence initial={false} mode="popLayout">
            {draft.photos.map((photo, index) => (
              <motion.div
                key={photo.src}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={small}
                className="relative h-44 shrink-0 overflow-hidden rounded-work bg-sunken"
                style={{ aspectRatio: Math.min(Math.max(photo.ratio, 0.6), 1.6) }}
              >
                <img src={photo.src} alt="" className="size-full object-cover" />
                <button
                  onClick={() => remove(index)}
                  className="absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-work bg-[var(--scrim)] text-white"
                  aria-label={`${index + 1}번째 사진 빼기`}
                >
                  <CloseIcon size={16} />
                </button>
              </motion.div>
            ))}
            {draft.photos.length < maxPhotos && (
              <motion.button
                key="add"
                layout
                transition={small}
                onClick={() => fileInput.current?.click()}
                className="grid h-44 w-36 shrink-0 place-items-center rounded-work border border-dashed border-line text-muted hover:border-ink hover:text-ink"
              >
                <span className="flex flex-col items-center gap-1 text-[14px] font-semibold">
                  <ImageIcon size={24} />
                  사진 {draft.photos.length}/{maxPhotos}
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={onPick} data-testid="photo-input" />

        <AnimatePresence>
          {error && (
            <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={enter} className="text-[14px] text-[#c4362b]" role="alert">
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        <label className="flex flex-col gap-1">
          <span className="sr-only">설명</span>
          <textarea
            ref={caption}
            value={draft.caption}
            onChange={(event) => onDraft({ ...draft, caption: event.target.value })}
            placeholder="사진에 한 줄 붙이기"
            rows={3}
            className="resize-none bg-transparent text-[19px] leading-[1.5] font-medium placeholder:text-faint"
          />
          <span className={`num self-end text-[14px] ${over ? "font-semibold text-[#c4362b]" : "text-faint"}`}>
            {draft.caption.length}/{maxCaption}
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[14px] text-muted">주제</span>
          {topics.map((topic) => {
            const selected = draft.topic === topic.id;
            return (
              <button
                key={topic.id}
                onClick={() => onDraft({ ...draft, topic: selected ? null : topic.id })}
                aria-pressed={selected}
                className={`h-9 rounded-work px-3 text-[14px] font-semibold ${selected ? "bg-ink text-surface" : "bg-sunken text-muted hover:text-ink"}`}
              >
                {topic.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

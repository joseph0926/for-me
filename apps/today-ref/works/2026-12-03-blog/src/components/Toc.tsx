import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import type { Block } from "../data";
import { Chevron } from "../icons";
import { marker, unfold, unfoldContent } from "../motion";

type Heading = Extract<Block, { t: "h2" | "h3" }>;

export function headingsOf(blocks: Block[]): Heading[] {
  return blocks.filter((b): b is Heading => b.t === "h2" || b.t === "h3");
}

// 고정된 위 줄(64px) 아래 96px에 읽는 선을 두고, 그 선을 지난 마지막 소제목을 지금 읽는 소제목으로 본다
const readingLine = 64 + 96;

function useActiveHeading(headings: Heading[]) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const update = () => {
      let current: string | null = null;
      for (const h of headings) {
        const el = document.getElementById(h.id);
        if (el && el.getBoundingClientRect().top <= readingLine) current = h.id;
      }
      // 글 끝에 닿으면 마지막 소제목을 고른다
      if (
        window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 4 &&
        headings.length
      ) {
        current = headings[headings.length - 1].id;
      }
      setActive(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [headings]);
  return active;
}

function jump(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  // 주소를 바꾸지 않는다. 주소 # 뒤는 화면 상태가 쓴다.
}

function TocList({
  headings,
  active,
  onPick,
}: {
  headings: Heading[];
  active: string | null;
  onPick?: () => void;
}) {
  return (
    <ol className="space-y-1">
      {headings.map((h) => {
        const on = h.id === active;
        return (
          <li key={h.id} className={h.t === "h3" ? "pl-4" : ""}>
            <button
              type="button"
              onClick={() => {
                jump(h.id);
                onPick?.();
              }}
              aria-current={on ? "location" : undefined}
              className={`press relative block w-full py-1 pl-4 text-left leading-snug hover:text-ink ${h.t === "h3" ? "text-[14px]" : "text-[15px]"} ${on ? "text-accent" : "text-muted"}`}
            >
              {on && (
                <motion.span
                  layoutId="toc-marker"
                  transition={marker}
                  aria-hidden
                  className="absolute top-[0.85em] left-0 h-1.5 w-1.5 rounded-full bg-accent"
                />
              )}
              {h.text}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// 펼침 영역: 높이를 실제 높이까지 바꿔 아래를 함께 밀고, 내용은 이동 없이 진해진다. 닫을 때도 같은 길이다.
function Unfold({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ height: 0 }}
      animate={{ height: "auto" }}
      exit={{ height: 0 }}
      transition={unfold}
      className="overflow-hidden"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={unfoldContent}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

// r2: 본문 오른쪽에 붙어 따라오는 목차. 넓은 화면에서만 옆에 두고, 좁은 화면에서는 머리 아래에서 펼친다.
export function TocSide({ blocks }: { blocks: Block[] }) {
  const headings = headingsOf(blocks);
  const active = useActiveHeading(headings);
  if (headings.length < 2) return null;
  return (
    <nav aria-label="목차" className="sticky top-24">
      <p className="mb-3 pl-4 text-[14px] font-semibold">목차</p>
      <TocList headings={headings} active={active} />
    </nav>
  );
}

export function TocInline({ blocks }: { blocks: Block[] }) {
  const headings = headingsOf(blocks);
  const active = useActiveHeading(headings);
  const [open, setOpen] = useState(false);
  if (headings.length < 2) return null;
  return (
    <nav aria-label="목차" className="mt-6">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="press inline-flex h-10 items-center gap-2 rounded-work border border-line px-3 text-[15px] hover:bg-sunken"
      >
        목차
        <span className="num text-faint">{headings.length}</span>
        <Chevron open={open} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <Unfold>
            <div className="pt-3">
              <TocList
                headings={headings}
                active={active}
                onPick={() => setOpen(false)}
              />
            </div>
          </Unfold>
        )}
      </AnimatePresence>
    </nav>
  );
}

// 좁은 화면에서 r2의 따라오는 목차를 대신하는 띠. 글 제목이 위 줄 아래로 지나간 뒤에만 위 줄 밑에서
// 불투명한 채로 내려오고, 지금 읽는 소제목 이름만 보인다. 누르면 목차가 펼쳐진다.
export function SectionStrip({ blocks }: { blocks: Block[] }) {
  const headings = headingsOf(blocks);
  const active = useActiveHeading(headings);
  const [past, setPast] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const update = () => {
      const title = document.getElementById("post-title");
      setPast(!!title && title.getBoundingClientRect().bottom < 64);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    if (!past) setOpen(false);
  }, [past]);

  if (headings.length < 2) return null;
  const name = headings.find((h) => h.id === active)?.text ?? "글머리";

  return (
    <div className="absolute inset-x-0 top-full h-0 xl:hidden">
      <AnimatePresence initial={false}>
        {past && (
          <motion.nav
            aria-label="지금 읽는 곳"
            initial={{ y: "-100%" }}
            animate={{ y: 0 }}
            exit={{ y: "-100%" }}
            transition={unfold}
            className="bg-surface shadow-[0_8px_16px_-12px_rgb(0_0_0/0.22)]"
          >
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="flex h-10 w-full items-center gap-2 px-5 text-left text-[14px] sm:px-8"
            >
              <span
                aria-hidden
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
              />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span className="sr-only">목차 펼치기</span>
              <Chevron open={open} className="shrink-0 text-muted" />
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <Unfold>
                  <div className="max-h-[60dvh] overflow-y-auto px-3 pb-3 sm:px-6">
                    <TocList
                      headings={headings}
                      active={active}
                      onPick={() => setOpen(false)}
                    />
                  </div>
                </Unfold>
              )}
            </AnimatePresence>
          </motion.nav>
        )}
      </AnimatePresence>
    </div>
  );
}

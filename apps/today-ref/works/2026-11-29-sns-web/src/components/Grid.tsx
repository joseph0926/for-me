import { motion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";

import type { Post } from "../data";
import { CheckIcon, StackIcon } from "../icons";
import { columnStagger, enter, hero } from "../motion";
import { href } from "../router";
import { isSavedByMe, userOf, useStore } from "../store";
import { useSaveMenu } from "./SaveMenu";

const gap = 12;

function columnsFor(width: number): number {
  if (width >= 1180) return 5;
  if (width >= 880) return 4;
  if (width >= 600) return 3;
  return 2;
}

// 사진을 원래 비율대로 가장 짧은 열에 차례로 쌓는다(r1). 열 수는 격자 폭에서 정한다.
export function Masonry({ posts, heroIds = true, appear = true }: { posts: Post[]; heroIds?: boolean; appear?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() => Math.min(window.innerWidth, 1440) - 32);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const count = columnsFor(width);
  const columnWidth = (width - gap * (count - 1)) / count;
  const columns: Post[][] = Array.from({ length: count }, () => []);
  const heights = new Array<number>(count).fill(0);
  for (const post of posts) {
    const shortest = heights.indexOf(Math.min(...heights));
    columns[shortest].push(post);
    heights[shortest] += columnWidth / post.photos[0].ratio + gap;
  }

  return (
    <div ref={box} className="flex items-start" style={{ gap }}>
      {columns.map((column, index) => (
        <div key={index} className="flex min-w-0 flex-1 flex-col" style={{ gap }}>
          {column.map((post, row) => (
            <Tile key={post.id} post={post} delay={appear ? Math.min(row, 3) * 0.06 + index * columnStagger : null} heroId={heroIds} />
          ))}
        </div>
      ))}
    </div>
  );
}

// delay가 null이면 처음부터 제자리에 둔다
function Tile({ post, delay, heroId }: { post: Post; delay: number | null; heroId: boolean }) {
  const { state } = useStore();
  const openSave = useSaveMenu();
  const author = userOf(post.author);
  const saved = isSavedByMe(state, post.id);
  const photo = post.photos[0];

  return (
    <motion.div
      layout="position"
      initial={delay === null ? false : { y: 12 }}
      animate={{ y: 0 }}
      transition={{ ...enter, delay: delay ?? 0 }}
      className="group relative"
    >
      <a href={href({ name: "post", id: post.id })} className="block overflow-hidden rounded-work bg-sunken" aria-label={`${author.name}: ${post.caption}`}>
        <motion.img
          layoutId={heroId ? `photo-${post.id}` : undefined}
          transition={hero}
          src={photo.src}
          alt=""
          draggable={false}
          className="block w-full object-cover transition-[filter] duration-200 group-hover:brightness-[0.82]"
          style={{ aspectRatio: photo.ratio }}
        />
      </a>

      {post.photos.length > 1 && (
        <span className="pointer-events-none absolute top-2 right-2 grid size-7 place-items-center rounded-work bg-[var(--scrim)] text-white">
          <StackIcon size={16} />
        </span>
      )}
      {saved && (
        <span className="pointer-events-none absolute top-2 left-2 grid size-7 place-items-center rounded-work bg-accent text-accent-ink" aria-label="담음">
          <CheckIcon size={16} />
        </span>
      )}

      {/* 마우스를 올렸을 때만 보이는 작성자와 담기. 휴대폰은 상세에서 담는다 */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden items-end justify-between gap-2 p-2.5 opacity-0 transition-opacity duration-200 group-focus-within:opacity-100 group-hover:opacity-100 sm:flex">
        <span className="truncate text-[14px] font-semibold text-white [text-shadow:0_1px_8px_rgb(0_0_0/0.5)]">{author.name}</span>
        <button
          onClick={(event) => openSave(post.id, event.currentTarget)}
          className={`pointer-events-auto h-9 shrink-0 rounded-work px-3 text-[14px] font-semibold ${saved ? "bg-accent text-accent-ink" : "bg-white text-[#0b0b0c]"}`}
        >
          {saved ? "담음" : "담기"}
        </button>
      </div>
    </motion.div>
  );
}

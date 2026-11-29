import { motion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";

import type { Post } from "../data";
import { CheckIcon, StackIcon } from "../icons";
import { columnStagger, enter, hero } from "../motion";
import { href } from "../router";
import { isSavedByMe, userOf, useStore } from "../store";

const gap = 8;

// 사진을 원래 비율대로 가장 짧은 열에 차례로 쌓는다(r1). 휴대폰 폭은 두 열, 태블릿처럼 넓으면 세 열.
export function Masonry({ posts, appear = true }: { posts: Post[]; appear?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const count = width >= 600 ? 3 : 2;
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
            <Tile key={post.id} post={post} delay={appear ? Math.min(row, 3) * 0.06 + index * columnStagger : null} />
          ))}
        </div>
      ))}
    </div>
  );
}

// delay가 null이면 처음부터 제자리에 둔다. 손가락에는 hover가 없어 작성자와 담기는 상세에서 본다
function Tile({ post, delay }: { post: Post; delay: number | null }) {
  const { state } = useStore();
  const author = userOf(post.author);
  const saved = isSavedByMe(state, post.id);
  const photo = post.photos[0];

  return (
    <motion.div initial={delay === null ? false : { y: 12 }} animate={{ y: 0 }} transition={{ ...enter, delay: delay ?? 0 }} className="relative">
      <a href={href({ name: "post", id: post.id })} className="block overflow-hidden rounded-work bg-sunken active:brightness-[0.86]" aria-label={`${author.name}: ${post.caption}`}>
        <motion.img
          layoutId={`photo-${post.id}`}
          transition={hero}
          src={photo.src}
          alt=""
          draggable={false}
          className="block w-full object-cover"
          style={{ aspectRatio: photo.ratio }}
        />
      </a>
      {post.photos.length > 1 && (
        <span className="pointer-events-none absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-work bg-[var(--scrim)] text-white">
          <StackIcon size={14} />
        </span>
      )}
      {saved && (
        <span className="pointer-events-none absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-work bg-accent text-accent-ink" aria-label="담음">
          <CheckIcon size={14} />
        </span>
      )}
    </motion.div>
  );
}

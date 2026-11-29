import { motion } from "motion/react";
import { useRef, useState } from "react";

import { CollectionCard } from "../components/CollectionCard";
import { Masonry } from "../components/Grid";
import { me, topics, type TopicId } from "../data";
import { BackIcon, NextIcon } from "../icons";
import { small } from "../motion";
import { href } from "../router";
import { useStore } from "../store";
import { buttonClass } from "../ui";

export function Home({ topic }: { topic: TopicId | null }) {
  const { state } = useStore();
  const posts = state.posts.filter((post) => post.author !== me && (topic === null || post.topic === topic));
  const picked = state.collections.filter((collection) => collection.owner !== me && (topic === null || collection.postIds.some((id) => posts.some((post) => post.id === id))));
  const label = topics.find((item) => item.id === topic)?.label;
  // 주제를 바꿀 때는 목록을 움직이지 않고 바로 바꾼다(반복해서 누르는 거르기). 처음 들어올 때만 격자가 올라온다
  const [firstTopic] = useState(topic);

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 sm:px-6">
      <TopicRow topic={topic} />
      {picked.length > 0 && <PickedRow key={`picked-${topic ?? "all"}`} collections={picked} />}
      <h2 className="mt-8 mb-4 text-[20px] font-[650] tracking-[-0.02em]">{label ? `${label} 사진` : "새로 올라온 사진"}</h2>
      <Masonry key={`grid-${topic ?? "all"}`} posts={posts} appear={topic === firstTopic} />
    </div>
  );
}

// 검색 아래 가로 주제 줄. 고른 주제만 옅은 면이 깔리고, 면이 미끄러져 옮겨 간다(r1)
function TopicRow({ topic }: { topic: TopicId | null }) {
  const items: { id: TopicId | null; label: string }[] = [{ id: null, label: "추천" }, ...topics];
  return (
    <nav aria-label="주제" className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto px-4 py-2 sm:mx-0 sm:px-0">
      {items.map((item) => {
        const selected = item.id === topic;
        return (
          <a
            key={item.label}
            href={href({ name: "home", topic: item.id })}
            aria-current={selected ? "page" : undefined}
            className={`relative shrink-0 rounded-work px-3.5 py-2 text-[15px] font-semibold ${selected ? "text-ink" : "text-muted hover:text-ink"}`}
          >
            {selected && <motion.span layoutId="topic-active" transition={small} className="absolute inset-0 rounded-work bg-sunken" />}
            <span className="relative">{item.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

function PickedRow({ collections }: { collections: ReturnType<typeof useStore>["state"]["collections"] }) {
  const strip = useRef<HTMLDivElement>(null);
  const scroll = (direction: 1 | -1) => strip.current?.scrollBy({ left: direction * 380, behavior: "smooth" });

  return (
    <section className="mt-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[20px] font-[650] tracking-[-0.02em]">사람들이 모은 것</h2>
        <div className="hidden gap-1 sm:flex">
          <button onClick={() => scroll(-1)} className={buttonClass.icon} aria-label="이전 모음">
            <BackIcon size={18} />
          </button>
          <button onClick={() => scroll(1)} className={buttonClass.icon} aria-label="다음 모음">
            <NextIcon size={18} />
          </button>
        </div>
      </div>
      <div ref={strip} className="scrollbar-none -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto scroll-smooth px-4 sm:mx-0 sm:scroll-px-0 sm:px-0">
        {collections.map((collection) => (
          <div key={collection.id} className="snap-start">
            <CollectionCard collection={collection} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function Following() {
  const { state } = useStore();
  const posts = state.posts.filter((post) => state.following.includes(post.author));
  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 sm:px-6">
      <h1 className="pt-6 pb-1 text-[28px] font-[650] tracking-[-0.03em]">팔로잉</h1>
      <p className="mb-6 text-[15px] text-muted">
        <span className="num">{state.following.length}</span>명의 새 사진
      </p>
      {posts.length ? (
        <Masonry posts={posts} />
      ) : (
        <div className="py-24 text-center">
          <p className="text-[20px] font-[650]">아직 팔로우한 사람이 없어요</p>
          <a href="#/" className={`${buttonClass.primary} mt-5`}>
            둘러보기
          </a>
        </div>
      )}
    </div>
  );
}

import { motion } from "motion/react";
import { useState } from "react";

import { Masonry } from "../components/Grid";
import { me, saveActivities, topics, type Post, type TopicId } from "../data";
import { relativeTime } from "../format";
import { hero, small } from "../motion";
import { go, href } from "../router";
import { userOf, useStore } from "../store";
import { Avatar, buttonClass, Empty, Segmented, StickyHead } from "../ui";

// 홈 위 '추천'과 '팔로잉' 두 글자 탭(r1). 추천은 주제 줄과 벽돌 격자, 팔로잉은 누가 무엇을 담았는지 보이는 피드다
function HomeHead({ feed }: { feed: "picks" | "following" }) {
  return (
    <StickyHead className="grid grid-cols-[44px_1fr_44px] items-center px-3 pt-1">
      <a href="#/" className="grid size-11 place-items-center" aria-label="틈 처음으로">
        {/* 연두 면은 '내가 모은 것'에만 쓰므로 로고는 먹색 면이다 */}
        <span className="grid size-7 place-items-center rounded-work bg-ink text-[15px] font-[650] text-surface">틈</span>
      </a>
      <div className="flex justify-center">
        <Segmented
          id="home"
          size="lg"
          value={feed}
          onChange={(next) => go(next === "picks" ? { name: "home", topic: null } : { name: "following" })}
          options={[
            { value: "picks", label: "추천" },
            { value: "following", label: "팔로잉" },
          ]}
        />
      </div>
      <span />
    </StickyHead>
  );
}

export function Home({ topic }: { topic: TopicId | null }) {
  const { state } = useStore();
  const posts = state.posts.filter((post) => post.author !== me && (topic === null || post.topic === topic));
  // 주제를 바꿀 때는 목록을 움직이지 않고 바로 바꾼다(반복해서 누르는 거르기). 처음 들어올 때만 격자가 올라온다
  const [firstTopic] = useState(topic);

  return (
    <div className="pb-28">
      <HomeHead feed="picks" />
      <TopicRow topic={topic} />
      <div className="px-3 pt-2">
        <Masonry key={`grid-${topic ?? "all"}`} posts={posts} appear={topic === firstTopic} />
      </div>
    </div>
  );
}

// 가로 주제 줄. 고른 주제만 옅은 면이 깔리고, 면이 미끄러져 옮겨 간다
function TopicRow({ topic }: { topic: TopicId | null }) {
  const items: { id: TopicId | null; label: string }[] = [{ id: null, label: "전체" }, ...topics];
  return (
    <nav aria-label="주제" className="scrollbar-none flex gap-1 overflow-x-auto px-3 py-2">
      {items.map((item) => {
        const selected = item.id === topic;
        return (
          <a
            key={item.label}
            href={href({ name: "home", topic: item.id })}
            onClick={(event) => {
              // 주제 바꾸기는 같은 화면 안의 거르기라 뒤로 가기 기록을 쌓지 않는다
              event.preventDefault();
              window.location.replace(href({ name: "home", topic: item.id }));
            }}
            aria-current={selected ? "page" : undefined}
            className={`relative shrink-0 rounded-work px-3.5 py-2 text-[15px] font-semibold ${selected ? "text-ink" : "text-muted"}`}
          >
            {selected && <motion.span layoutId="topic-active" transition={small} className="absolute inset-0 rounded-work bg-sunken" />}
            <span className="relative">{item.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

type FeedItem =
  | { kind: "save"; id: string; actor: string; collectionId: string; postIds: string[]; at: number }
  | { kind: "post"; id: string; actor: string; post: Post; at: number };

// 팔로우한 사람의 새 사진과 담기 활동을 시간순으로 섞는다(r1)
export function Following() {
  const { state } = useStore();
  const items: FeedItem[] = [
    ...state.posts.filter((post) => state.following.includes(post.author)).map((post): FeedItem => ({ kind: "post", id: post.id, actor: post.author, post, at: post.at })),
    ...saveActivities.filter((activity) => state.following.includes(activity.actor)).map((activity): FeedItem => ({ kind: "save", ...activity })),
  ].sort((a, b) => b.at - a.at);

  // 같은 사진이 피드에 두 번 나오면 상세로 이어지는 공유 요소는 처음 것에만 붙인다
  const heroed = new Set<string>();
  const heroFor = (postId: string) => {
    if (heroed.has(postId)) return undefined;
    heroed.add(postId);
    return `photo-${postId}`;
  };

  return (
    <div className="pb-28">
      <HomeHead feed="following" />
      {items.length ? (
        <ul className="flex flex-col gap-7 pt-3">
          {items.map((item) => (
            <FeedRow key={`${item.kind}-${item.id}`} item={item} heroFor={heroFor} />
          ))}
        </ul>
      ) : (
        <Empty title="아직 팔로우한 사람이 없어요">
          <a href="#/" className={`${buttonClass.primary} mt-5`}>
            추천 보기
          </a>
        </Empty>
      )}
    </div>
  );
}

function FeedRow({ item, heroFor }: { item: FeedItem; heroFor: (postId: string) => string | undefined }) {
  const { state } = useStore();
  const actor = userOf(item.actor);
  const collection = item.kind === "save" ? state.collections.find((entry) => entry.id === item.collectionId) : undefined;
  const posts =
    item.kind === "save"
      ? item.postIds.map((id) => state.posts.find((post) => post.id === id)).filter((post) => post !== undefined)
      : [item.post];
  const strip = item.kind === "post" ? item.post.photos.map((photo) => ({ post: item.post, photo })) : posts.map((post) => ({ post, photo: post.photos[0] }));

  return (
    <li>
      <div className="flex items-center gap-2.5 px-6">
        <a href={href({ name: "user", handle: actor.handle, tab: "posts" })} aria-label={actor.name}>
          <Avatar user={actor} size={36} />
        </a>
        <p className="min-w-0 flex-1 text-[14px] leading-[1.4]">
          <a href={href({ name: "user", handle: actor.handle, tab: "posts" })} className="font-[650]">
            {actor.name}
          </a>
          <span className="text-faint"> · {relativeTime(item.at)}</span>
          <br />
          {item.kind === "save" && collection ? (
            <span className="text-muted">
              <span className="num">{posts.length}</span>장을{" "}
              <a href={href({ name: "collection", id: collection.id })} className="font-semibold text-ink">
                {collection.name}
              </a>
              에 담았어요
            </span>
          ) : (
            <span className="text-muted">
              새 사진{item.kind === "post" && item.post.photos.length > 1 ? ` ${item.post.photos.length}장` : ""}을 올렸어요
            </span>
          )}
        </p>
      </div>

      <div className="scrollbar-none mt-3 flex snap-x snap-mandatory scroll-px-6 gap-2 overflow-x-auto px-6">
        {strip.map(({ post, photo }, index) => (
          <a
            key={photo.src}
            href={href({ name: "post", id: post.id })}
            className="h-[260px] shrink-0 snap-start overflow-hidden rounded-work bg-sunken active:brightness-[0.86]"
            style={{ aspectRatio: Math.min(Math.max(photo.ratio, 0.66), 1.5) }}
            aria-label={post.caption}
          >
            <motion.img
              layoutId={index === 0 || item.kind === "save" ? heroFor(post.id) : undefined}
              transition={hero}
              src={photo.src}
              alt=""
              draggable={false}
              className="size-full object-cover"
            />
          </a>
        ))}
      </div>
      {item.kind === "post" && <p className="mt-2.5 px-6 text-[15px] leading-[1.55]">{item.post.caption}</p>}
    </li>
  );
}

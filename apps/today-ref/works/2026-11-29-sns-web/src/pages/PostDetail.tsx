import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type FormEvent } from "react";

import { useSaveMenu } from "../components/SaveMenu";
import { Masonry } from "../components/Grid";
import { me, topics, type Post } from "../data";
import { BackIcon, CheckIcon, HeartIcon, NextIcon, ReplyIcon } from "../icons";
import { easeOutCubic, enter, hero } from "../motion";
import { href } from "../router";
import { followerCount, isSavedByMe, likeCount, saveCount, userOf, useStore } from "../store";
import { Avatar, buttonClass, PressButton, RollingCount } from "../ui";
import { compactCount, fullTime, relativeTime } from "../format";

export function PostDetail({ id }: { id: string }) {
  const { state } = useStore();
  const post = state.posts.find((item) => item.id === id);
  if (!post) {
    return (
      <div className="py-32 text-center">
        <p className="text-[20px] font-[650]">글을 찾지 못했어요</p>
        <a href="#/" className={`${buttonClass.primary} mt-5`}>
          둘러보기
        </a>
      </div>
    );
  }
  const similar = state.posts.filter((item) => item.id !== post.id && item.author !== me).sort((a, b) => Number(b.topic === post.topic) - Number(a.topic === post.topic));

  return (
    <div className="pb-24">
      <div className="grid grid-cols-[minmax(0,1fr)] border-b border-line lg:grid-cols-[minmax(0,1fr)_420px]">
        <Stage key={post.id} post={post} />
        <Side post={post} />
      </div>
      <section className="mx-auto max-w-[1440px] px-4 pt-10 sm:px-6">
        <h2 className="mb-4 text-[20px] font-[650] tracking-[-0.02em]">이런 사진도 좋아할 거예요</h2>
        <Masonry key={post.id} posts={similar.slice(0, 20)} />
      </section>
    </div>
  );
}

// 왼쪽 넓은 면 가운데 큰 사진(r3). 첫 장은 격자 칸에서 이어져 커진다.
function Stage({ post }: { post: Post }) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const count = post.photos.length;
  const photo = post.photos[index];

  const move = (step: 1 | -1) => {
    const next = index + step;
    if (next < 0 || next >= count) return;
    setDirection(step);
    setIndex(next);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea")) return;
      if (event.key === "ArrowRight") move(1);
      if (event.key === "ArrowLeft") move(-1);
      if (event.key === "Escape") window.history.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="relative flex items-center justify-center bg-surface px-4 pt-16 pb-8 sm:px-16 lg:min-h-[calc(100dvh-72px)] lg:py-10">
      <button onClick={() => window.history.back()} className={`${buttonClass.square} absolute top-4 left-4 z-10`} aria-label="뒤로">
        <BackIcon />
      </button>

      <div className="relative flex max-h-[78dvh] w-full items-center justify-center">
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <motion.img
            key={photo.src}
            layoutId={index === 0 ? `photo-${post.id}` : undefined}
            custom={direction}
            src={photo.src}
            alt={post.caption}
            draggable={false}
            className="max-h-[78dvh] max-w-full rounded-work object-contain"
            style={{ aspectRatio: photo.ratio }}
            variants={{
              from: (d: number) => ({ x: d * 24, opacity: 0, filter: "blur(2px)" }),
              at: { x: 0, opacity: 1, filter: "blur(0px)" },
              gone: (d: number) => ({ x: d * -24, opacity: 0, filter: "blur(2px)" }),
            }}
            initial="from"
            animate="at"
            exit="gone"
            transition={{ ...enter, layout: hero }}
          />
        </AnimatePresence>
      </div>

      {count > 1 && (
        <>
          <button
            onClick={() => move(-1)}
            disabled={index === 0}
            className={`${buttonClass.square} absolute top-1/2 left-4 -translate-y-1/2`}
            aria-label="이전 사진"
          >
            <BackIcon />
          </button>
          <button
            onClick={() => move(1)}
            disabled={index === count - 1}
            className={`${buttonClass.square} absolute top-1/2 right-4 -translate-y-1/2`}
            aria-label="다음 사진"
          >
            <NextIcon />
          </button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5" aria-label={`${count}장 중 ${index + 1}번째`}>
            {post.photos.map((item, dot) => (
              <span key={item.src} className={`h-1.5 rounded-[2px] transition-all duration-200 ${dot === index ? "w-5 bg-ink" : "w-1.5 bg-line"}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// 오른쪽 단: 작성자, 설명, 담은 사람과 담긴 모음, 담기, 반응 수, 답글(r3, r5)
function Side({ post }: { post: Post }) {
  const { state, dispatch } = useStore();
  const openSave = useSaveMenu();
  const author = userOf(post.author);
  const saved = isSavedByMe(state, post.id);
  const liked = state.liked.includes(post.id);
  const following = state.following.includes(author.handle);
  const inCollections = state.collections.filter((collection) => collection.postIds.includes(post.id));
  const topic = topics.find((item) => item.id === post.topic);

  return (
    <aside className="flex min-w-0 flex-col gap-7 px-5 py-6 lg:sticky lg:top-[72px] lg:max-h-[calc(100dvh-72px)] lg:overflow-y-auto lg:border-l lg:border-line lg:px-7 lg:py-8">
      <div className="flex items-center gap-3">
        <a href={href({ name: "user", handle: author.handle, tab: "posts" })} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar user={author} size={44} />
          <span className="min-w-0">
            <span className="block truncate text-[16px] font-[650]">{author.name}</span>
            <span className="num block truncate text-[14px] text-muted">
              @{author.handle} · 팔로워 {compactCount(followerCount(state, author))}
            </span>
          </span>
        </a>
        {author.handle !== me && <FollowButton handle={author.handle} following={following} />}
      </div>

      <div>
        <p className="text-[22px] leading-[1.4] font-semibold tracking-[-0.02em] text-balance">{post.caption}</p>
        <p className="mt-2 text-[14px] text-muted">
          {fullTime(post.at)}
          {topic && (
            <>
              {" · "}
              <a href={href({ name: "home", topic: topic.id })} className="font-semibold text-ink underline-offset-4 hover:underline">
                {topic.label}
              </a>
            </>
          )}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <PressButton onClick={(event) => openSave(post.id, event.currentTarget)} className={`${saved ? buttonClass.saved : buttonClass.primary} flex-1`}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={saved ? "saved" : "save"}
              initial={{ scale: 0.5, opacity: 0, filter: "blur(2px)" }}
              animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
              exit={{ scale: 0.5, opacity: 0, filter: "blur(2px)" }}
              transition={{ duration: 0.2 }}
              className="inline-flex items-center gap-1.5"
            >
              {saved && <CheckIcon size={16} />}
              {saved ? "담음" : "모음에 담기"}
            </motion.span>
          </AnimatePresence>
        </PressButton>
        <PressButton
          onClick={() => dispatch({ type: "like", postId: post.id })}
          aria-pressed={liked}
          className={`${buttonClass.secondary} gap-2`}
          aria-label={liked ? "좋아요 취소" : "좋아요"}
        >
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span key={liked ? "on" : "off"} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={{ duration: 0.2 }}>
              <HeartIcon size={18} filled={liked} />
            </motion.span>
          </AnimatePresence>
          <RollingCount value={likeCount(state, post)} />
        </PressButton>
      </div>

      <section>
        <p className="mb-2 text-[15px]">
          <b className="num font-[650]">
            <RollingCount value={saveCount(state, post)} />
          </b>
          명이 모음에 담았어요
        </p>
        <ul className="flex flex-col">
          <AnimatePresence initial={false}>
            {inCollections.slice(0, 4).map((collection) => {
              const cover = state.posts.find((item) => item.id === collection.postIds[0]);
              const owner = userOf(collection.owner);
              return (
                <motion.li key={collection.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={enter}>
                  <a href={href({ name: "collection", id: collection.id })} className="-mx-2 flex items-center gap-3 rounded-work px-2 py-2 hover:bg-sunken">
                    <span className="size-11 shrink-0 overflow-hidden rounded-work bg-sunken">
                      {cover && <img src={cover.photos[0].src} alt="" className="size-full object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate text-[15px] font-semibold">
                        {collection.name}
                        {collection.owner === me && <span className="size-2 shrink-0 rounded-full bg-accent" aria-label="내 모음" />}
                      </span>
                      <span className="num block truncate text-[14px] text-muted">
                        {collection.postIds.length}개 · @{owner.handle}
                      </span>
                    </span>
                  </a>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      </section>

      <Replies post={post} />
    </aside>
  );
}

export function FollowButton({ handle, following }: { handle: string; following: boolean }) {
  const { dispatch } = useStore();
  return (
    <PressButton onClick={() => dispatch({ type: "follow", handle })} className={`${following ? buttonClass.secondary : buttonClass.primary} min-w-[84px] overflow-hidden`} aria-pressed={following}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={following ? "on" : "off"}
          initial={{ y: 6, opacity: 0 }}
          animate={{ y: 0, opacity: 1, transition: { duration: 0.16, delay: 0.04, ease: easeOutCubic } }}
          exit={{ y: -6, opacity: 0, transition: { duration: 0.1, ease: easeOutCubic } }}
        >
          {following ? "팔로잉" : "팔로우"}
        </motion.span>
      </AnimatePresence>
    </PressButton>
  );
}

function Replies({ post }: { post: Post }) {
  const { dispatch } = useStore();
  const [text, setText] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    dispatch({ type: "reply", postId: post.id, text: trimmed });
    setText("");
  };

  return (
    <section>
      <p className="mb-1 flex items-center gap-1.5 text-[15px] font-[650]">
        <ReplyIcon size={18} /> 답글 <span className="num text-muted">{post.replies.length}</span>
      </p>
      <ul className="flex flex-col">
        <AnimatePresence initial={false}>
          {post.replies.map((reply) => {
            const author = userOf(reply.author);
            return (
              <motion.li key={reply.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={enter} className="flex gap-3 py-2.5">
                <a href={href({ name: "user", handle: author.handle, tab: "posts" })} aria-label={author.name}>
                  <Avatar user={author} size={32} />
                </a>
                <div className="min-w-0">
                  <p className="text-[14px]">
                    <b className="font-semibold">{author.name}</b> <span className="text-muted">@{author.handle} · {relativeTime(reply.at)}</span>
                  </p>
                  <p className="text-[15px] leading-[1.55]">{reply.text}</p>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      <form onSubmit={submit} className="mt-3 flex items-center gap-2">
        <Avatar user={userOf(me)} size={32} />
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={300}
          placeholder={`@${post.author} 님에게 답글`}
          aria-label="답글"
          className="h-11 min-w-0 flex-1 rounded-work border border-line bg-raised px-3 text-[15px] placeholder:text-faint focus:border-ink"
        />
        <button type="submit" disabled={!text.trim()} className={buttonClass.primary}>
          보내기
        </button>
      </form>
    </section>
  );
}

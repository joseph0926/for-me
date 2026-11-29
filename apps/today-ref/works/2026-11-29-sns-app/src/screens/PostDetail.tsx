import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent, type UIEvent } from "react";

import { useSaveSheet } from "../components/SaveSheet";
import { Masonry } from "../components/Grid";
import { me, topics, type Post } from "../data";
import { compactCount, fullTime, relativeTime } from "../format";
import { BackIcon, CheckIcon, HeartIcon, ReplyIcon, ShareIcon } from "../icons";
import { easeOutCubic, enter, hero } from "../motion";
import { back, href } from "../router";
import { followerCount, isSavedByMe, likeCount, saveCount, userOf, useStore } from "../store";
import { Avatar, buttonClass, PressButton, RollingCount, useToast } from "../ui";

// 글 상세(r3): 화면 폭 사진, 그 아래 반응 줄과 오른쪽 끝 담기, 올린 사람과 설명, 담긴 모음, 답글(r6), 비슷한 사진
export function PostDetail({ id }: { id: string }) {
  const { state } = useStore();
  const post = state.posts.find((item) => item.id === id);
  if (!post) {
    return (
      <div className="px-6 pt-32 text-center">
        <p className="text-[18px] font-[650]">글을 찾지 못했어요</p>
        <a href="#/" className={`${buttonClass.primary} mt-5`}>
          홈으로
        </a>
      </div>
    );
  }
  const similar = state.posts
    .filter((item) => item.id !== post.id && item.author !== me)
    .sort((a, b) => Number(b.topic === post.topic) - Number(a.topic === post.topic))
    .slice(0, 12);

  return (
    <div className="pb-24">
      <Photos key={post.id} post={post} />
      <Reactions post={post} />
      <About post={post} />
      <SavedIn post={post} />
      <Replies post={post} />
      <section className="px-3 pt-8">
        <h2 className="mb-3 px-3 text-[17px] font-[650] tracking-[-0.02em]">이런 사진도 좋아할 거예요</h2>
        {/* 이 화면의 큰 사진과 같은 공유 요소 이름이 겹치지 않도록, 아래 격자는 지금 글을 뺀 것만 둔다 */}
        <Masonry key={post.id} posts={similar} />
      </section>
    </div>
  );
}

// 사진이 화면 폭을 채운다. 여러 장이면 옆으로 넘기고 아래 점이 몇 번째인지 보여 준다. 첫 장은 격자 칸에서 이어져 커진다
function Photos({ post }: { post: Post }) {
  const [index, setIndex] = useState(0);
  const count = post.photos.length;
  // 틀의 비율은 첫 장을 따른다. 격자 칸에서 이어져 커지는 첫 장이 틀을 꽉 채우고, 4:5보다 길게 하지 않아 반응 줄이 첫 화면에 보인다
  const frameRatio = Math.min(Math.max(post.photos[0].ratio, 0.8), 1.91);

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const strip = event.currentTarget;
    setIndex(Math.round(strip.scrollLeft / strip.clientWidth));
  };

  return (
    <div className="relative bg-sunken">
      <div
        onScroll={onScroll}
        className="scrollbar-none flex snap-x snap-mandatory overflow-x-auto"
        style={{ aspectRatio: frameRatio }}
        aria-label={count > 1 ? `사진 ${count}장 중 ${index + 1}번째` : undefined}
      >
        {post.photos.map((photo, slot) => (
          <div key={photo.src} className="grid h-full w-full shrink-0 snap-center place-items-center">
            <motion.img
              layoutId={slot === 0 ? `photo-${post.id}` : undefined}
              transition={hero}
              src={photo.src}
              alt={slot === 0 ? post.caption : ""}
              draggable={false}
              className="max-h-full max-w-full object-contain"
              style={{ aspectRatio: photo.ratio }}
            />
          </div>
        ))}
      </div>

      <button onClick={back} className={`${buttonClass.onPhoto} absolute top-3 left-3`} aria-label="뒤로">
        <BackIcon size={20} />
      </button>
      {/* 몇 번째 장인지는 틈 웹처럼 아래 점 하나로만 보인다. 위에 '1/2'를 함께 두면 같은 값을 두 번 말한다 */}
      {count > 1 && (
        <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 gap-1.5" aria-hidden="true">
          {post.photos.map((photo, dot) => (
            <span key={photo.src} className={`h-1.5 rounded-[2px] transition-all duration-200 ${dot === index ? "w-5 bg-white" : "w-1.5 bg-white/50"}`} />
          ))}
        </div>
      )}
    </div>
  );
}

// 좋아요와 답글 수, 공유 줄 오른쪽 끝에 담기(r3)
function Reactions({ post }: { post: Post }) {
  const { state, dispatch } = useStore();
  const openSave = useSaveSheet();
  const toast = useToast();
  const saved = isSavedByMe(state, post.id);
  const liked = state.liked.includes(post.id);

  const share = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      toast("글 주소를 복사했어요");
    } catch {
      toast("주소를 복사하지 못했어요");
    }
  };

  return (
    <div className="flex items-center gap-0.5 px-4 pt-2">
      <PressButton
        onClick={() => dispatch({ type: "like", postId: post.id })}
        aria-pressed={liked}
        aria-label={liked ? "좋아요 취소" : "좋아요"}
        className="flex h-11 items-center gap-1.5 rounded-work px-2 text-[15px] font-semibold"
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span key={liked ? "on" : "off"} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={{ duration: 0.2 }}>
            <HeartIcon size={24} filled={liked} />
          </motion.span>
        </AnimatePresence>
        <RollingCount value={likeCount(state, post)} />
      </PressButton>
      <button
        onClick={() => document.getElementById("reply-input")?.focus()}
        className="flex h-11 items-center gap-1.5 rounded-work px-2 text-[15px] font-semibold"
        aria-label={`답글 ${post.replies.length}개, 답글 쓰기`}
      >
        <ReplyIcon size={23} />
        <span className="num">{post.replies.length}</span>
      </button>
      <button onClick={share} className={buttonClass.icon} aria-label="공유">
        <ShareIcon size={22} />
      </button>
      <span className="flex-1" />
      <PressButton onClick={() => openSave(post.id)} className={saved ? buttonClass.saved : buttonClass.primary}>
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
            {saved ? "담음" : "담기"}
          </motion.span>
        </AnimatePresence>
      </PressButton>
    </div>
  );
}

function About({ post }: { post: Post }) {
  const { state } = useStore();
  const author = userOf(post.author);
  const topic = topics.find((item) => item.id === post.topic);

  return (
    <div className="px-6 pt-3">
      <div className="flex items-center gap-3">
        <a href={href({ name: "user", handle: author.handle, tab: "posts" })} className="flex min-w-0 flex-1 items-center gap-2.5">
          <Avatar user={author} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-[15px] leading-tight font-[650]">{author.name}</span>
            <span className="num block truncate text-[13px] text-muted">
              @{author.handle} · 팔로워 {compactCount(followerCount(state, author))}
            </span>
          </span>
        </a>
        {author.handle !== me && <FollowButton handle={author.handle} following={state.following.includes(author.handle)} />}
      </div>
      <p className="mt-3 text-[19px] leading-[1.45] font-semibold tracking-[-0.015em] text-balance">{post.caption}</p>
      <p className="mt-1.5 text-[13px] text-muted">
        {fullTime(post.at)}
        {topic && (
          <>
            {" · "}
            <a href={href({ name: "home", topic: topic.id })} className="font-semibold text-ink">
              {topic.label}
            </a>
          </>
        )}
      </p>
    </div>
  );
}

// 몇 명이 담았는지 한 줄과 이 글이 담긴 모음 행. 내 모음에는 연두 점
function SavedIn({ post }: { post: Post }) {
  const { state } = useStore();
  const inCollections = state.collections.filter((collection) => collection.postIds.includes(post.id));

  return (
    <section className="px-6 pt-7">
      <p className="text-[15px]">
        <b className="num font-[650]">
          <RollingCount value={saveCount(state, post)} />
        </b>
        명이 모음에 담았어요
      </p>
      {inCollections.length > 0 && (
        <ul className="mt-1.5">
          <AnimatePresence initial={false}>
            {inCollections.slice(0, 4).map((collection) => {
              const cover = state.posts.find((item) => item.id === collection.postIds[0]);
              const owner = userOf(collection.owner);
              return (
                <motion.li key={collection.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={enter}>
                  <a href={href({ name: "collection", id: collection.id })} className="-mx-2 flex items-center gap-3 rounded-work px-2 py-2 active:bg-sunken">
                    <span className="size-11 shrink-0 overflow-hidden rounded-work bg-sunken">
                      {cover && <img src={cover.photos[0].src} alt="" className="size-full object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate text-[15px] font-semibold">
                        {collection.name}
                        {collection.owner === me && <span className="size-2 shrink-0 rounded-full bg-accent" aria-label="내 모음" />}
                      </span>
                      <span className="num block truncate text-[13px] text-muted">
                        @{owner.handle} · {collection.postIds.length}개
                      </span>
                    </span>
                  </a>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

export function FollowButton({ handle, following, wide = false }: { handle: string; following: boolean; wide?: boolean }) {
  const { dispatch } = useStore();
  return (
    <PressButton
      onClick={() => dispatch({ type: "follow", handle })}
      className={`${following ? buttonClass.secondary : buttonClass.primary} ${wide ? "flex-1" : "min-w-[84px]"} overflow-hidden`}
      aria-pressed={following}
    >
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

// 답글 행(r6): 아바타, 이름과 @아이디와 시각 한 줄, 본문. 구분선 없이 여백으로 나눈다
function Replies({ post }: { post: Post }) {
  return (
    <section id="replies" className="px-6 pt-7">
      <h2 className="flex items-center gap-1.5 text-[17px] font-[650] tracking-[-0.02em]">
        답글 <span className="num text-muted">{post.replies.length}</span>
      </h2>
      {post.replies.length === 0 && <p className="pt-2 text-[14px] text-muted">첫 답글을 남겨 보세요</p>}
      <ul>
        <AnimatePresence initial={false}>
          {post.replies.map((reply) => {
            const author = userOf(reply.author);
            return (
              <motion.li key={reply.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={enter} className="flex gap-2.5 pt-3.5">
                <a href={href({ name: "user", handle: author.handle, tab: "posts" })} aria-label={author.name}>
                  <Avatar user={author} size={32} />
                </a>
                <div className="min-w-0">
                  <p className="truncate text-[13px]">
                    <b className="text-[14px] font-semibold">{author.name}</b> <span className="text-muted">@{author.handle} · {relativeTime(reply.at)}</span>
                  </p>
                  <p className="text-[15px] leading-[1.5]">{reply.text}</p>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </section>
  );
}

// 화면 아래에 붙은 답글 칸. 상세에서는 탭 막대 대신 이 칸이 아래를 맡는다
export function ReplyBar({ postId }: { postId: string }) {
  const { state, dispatch } = useStore();
  const [text, setText] = useState("");
  const post = state.posts.find((item) => item.id === postId);
  if (!post) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    dispatch({ type: "reply", postId, text: trimmed });
    setText("");
    // 붙은 답글이 보이도록 답글 칸 끝까지 내린다
    window.requestAnimationFrame(() => document.getElementById("replies")?.lastElementChild?.lastElementChild?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };

  return (
    <form onSubmit={submit} className="absolute inset-x-0 bottom-0 z-30 flex items-center gap-2 bg-surface px-4 py-2.5 shadow-[0_-1px_0_var(--line)]">
      <Avatar user={userOf(me)} size={32} />
      <input
        id="reply-input"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={300}
        enterKeyHint="send"
        placeholder={`@${post.author} 님에게 답글`}
        aria-label="답글"
        className="h-11 min-w-0 flex-1 rounded-work bg-sunken px-3 text-[16px] placeholder:text-faint"
      />
      <AnimatePresence initial={false}>
        {text.trim() && (
          <motion.button
            type="submit"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.14, ease: easeOutCubic }}
            className={buttonClass.primary}
          >
            보내기
          </motion.button>
        )}
      </AnimatePresence>
    </form>
  );
}

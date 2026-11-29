import { motion } from "motion/react";

import { Masonry } from "../components/Grid";
import { me } from "../data";
import { BackIcon, SearchIcon, ShareIcon } from "../icons";
import { enter } from "../motion";
import { back, go, href } from "../router";
import { userOf, useStore } from "../store";
import { Avatar, buttonClass, PressButton, useToast } from "../ui";
import { FollowButton } from "./PostDetail";

// 모음 화면(r2): 위 뒤로와 검색, 가운데 큰 모음 이름과 정보 한 줄, 격자 위에 떠 있는 조작 막대
export function CollectionPage({ id }: { id: string }) {
  const { state } = useStore();
  const collection = state.collections.find((item) => item.id === id);
  if (!collection) {
    return (
      <div className="pt-2">
        <button onClick={back} className={`${buttonClass.icon} ml-1`} aria-label="뒤로">
          <BackIcon />
        </button>
        <p className="pt-24 text-center text-[18px] font-[650]">모음을 찾지 못했어요</p>
      </div>
    );
  }
  const owner = userOf(collection.owner);
  const posts = collection.postIds.map((postId) => state.posts.find((post) => post.id === postId)).filter((post) => post !== undefined);
  const searchInside = () => go({ name: "search", q: "", scope: { kind: "collection", id: collection.id } });

  return (
    <div className="pb-28">
      <div className="flex h-12 items-center justify-between px-1">
        <button onClick={back} className={buttonClass.icon} aria-label="뒤로">
          <BackIcon />
        </button>
        <button onClick={searchInside} className={buttonClass.icon} aria-label="이 모음 안에서 검색">
          <SearchIcon />
        </button>
      </div>

      <motion.header initial={{ y: 10 }} animate={{ y: 0 }} transition={enter} className="flex flex-col items-center gap-3 px-6 pt-3 pb-7 text-center">
        <h1 className="display text-balance">{collection.name}</h1>
        <a href={href({ name: "user", handle: owner.handle, tab: "collections" })} className="flex items-center gap-2 text-[14px] text-muted">
          <Avatar user={owner} size={22} />
          <span className="num">
            @{owner.handle} · {posts.length}개
          </span>
        </a>
      </motion.header>

      <div className="px-3">
        {posts.length ? <Masonry posts={posts} /> : <p className="py-16 text-center text-[16px] text-muted">아직 담은 사진이 없어요</p>}
      </div>
    </div>
  );
}

// 격자 위에 떠 있는 조작 막대(r2). 스크롤 영역 밖에 두어야 목록과 함께 밀려 올라가지 않는다.
// 이 안에서 검색은 r2처럼 위 머리 줄의 검색만 맡는다(막대에 두면 같은 일을 하는 버튼이 한 화면에 둘이 된다)
export function CollectionBar({ id }: { id: string }) {
  const { state } = useStore();
  const toast = useToast();
  const collection = state.collections.find((item) => item.id === id);
  if (!collection) return null;
  const owner = userOf(collection.owner);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast("모음 주소를 복사했어요");
    } catch {
      toast("주소를 복사하지 못했어요");
    }
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-1 rounded-work bg-raised p-1 shadow-[var(--shadow)] ring-1 ring-line">
        {/* 내 모음이면 팔로우 대신 담은 수를 보여 준다 */}
        {collection.owner === me ? (
          <span className="num px-3 text-[14px] font-semibold">내 모음 · {collection.postIds.length}개</span>
        ) : (
          <FollowButton handle={owner.handle} following={state.following.includes(owner.handle)} />
        )}
        <PressButton onClick={share} className={buttonClass.icon} aria-label="공유">
          <ShareIcon />
        </PressButton>
      </div>
    </div>
  );
}

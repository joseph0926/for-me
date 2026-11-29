import { motion } from "motion/react";

import { Masonry } from "../components/Grid";
import { me } from "../data";
import { compactCount } from "../format";
import { ShareIcon } from "../icons";
import { enter } from "../motion";
import { href } from "../router";
import { userOf, useStore } from "../store";
import { Avatar, buttonClass, useToast } from "../ui";
import { FollowButton } from "./PostDetail";

// 가운데 큰 모음 이름, 만든 사람과 팔로워, 팔로우와 공유 뒤 바로 격자(r2)
export function CollectionPage({ id }: { id: string }) {
  const { state } = useStore();
  const toast = useToast();
  const collection = state.collections.find((item) => item.id === id);
  if (!collection) {
    return <p className="py-32 text-center text-[20px] font-[650]">모음을 찾지 못했어요</p>;
  }
  const owner = userOf(collection.owner);
  const posts = collection.postIds.map((postId) => state.posts.find((post) => post.id === postId)).filter((post) => post !== undefined);

  const share = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      toast("모음 주소를 복사했어요");
    } catch {
      toast("주소를 복사하지 못했어요. 주소창에서 복사해 주세요");
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 sm:px-6">
      <motion.header initial={{ y: 10 }} animate={{ y: 0 }} transition={enter} className="flex flex-col items-center gap-4 pt-12 pb-10 text-center">
        <h1 className="display max-w-[16ch] text-balance">{collection.name}</h1>
        <a href={href({ name: "user", handle: owner.handle, tab: "collections" })} className="flex items-center gap-2 text-[15px] text-muted hover:text-ink">
          <Avatar user={owner} size={24} />
          <span className="num">
            @{owner.handle} · {posts.length}개 · 팔로워 {compactCount(collection.followers)}
          </span>
        </a>
        <div className="mt-2 flex gap-2">
          {collection.owner !== me && <FollowButton handle={owner.handle} following={state.following.includes(owner.handle)} />}
          <button onClick={share} className={buttonClass.square} aria-label="공유">
            <ShareIcon size={18} />
          </button>
        </div>
      </motion.header>
      {posts.length ? <Masonry posts={posts} /> : <p className="py-20 text-center text-[17px] text-muted">아직 담은 사진이 없어요</p>}
    </div>
  );
}

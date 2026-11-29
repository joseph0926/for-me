import { motion } from "motion/react";

import { CollectionCard } from "../components/CollectionCard";
import { Masonry } from "../components/Grid";
import { me, users } from "../data";
import { compactCount } from "../format";
import { enter } from "../motion";
import { go, href } from "../router";
import { followerCount, userOf, useStore } from "../store";
import { Avatar, buttonClass, RollingCount, Segmented } from "../ui";
import { FollowButton } from "./PostDetail";

// 큰 이름과 숫자로 시작하는 프로필(r2). 글과 모음 두 칸 전환 아래를 격자로 채운다.
export function Profile({ handle, tab }: { handle: string; tab: "posts" | "collections" }) {
  const { state } = useStore();
  const user = users.find((item) => item.handle === handle);
  if (!user) {
    return (
      <div className="py-32 text-center">
        <p className="text-[20px] font-[650]">@{handle} 님을 찾지 못했어요</p>
      </div>
    );
  }
  const posts = state.posts.filter((post) => post.author === handle);
  const collections = state.collections.filter((collection) => collection.owner === handle);
  const following = state.following.includes(handle);
  // 팔로워 얼굴 셋은 견본 사람 중 이 사람이 아닌 셋
  const faces = users.filter((item) => item.handle !== handle).slice(1, 4);
  const followingCount = handle === me ? state.following.length : user.following;

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 sm:px-6">
      <motion.header initial={{ y: 10 }} animate={{ y: 0 }} transition={enter} className="flex flex-col gap-6 pt-8 pb-8 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-center gap-5">
          <Avatar user={user} size={96} />
          <div className="min-w-0">
            <h1 className="display truncate">{user.name}</h1>
            <p className="mt-1.5 text-[16px] text-muted">@{user.handle}</p>
          </div>
        </div>
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-3">
            <span className="flex -space-x-2">
              {faces.map((face) => (
                <span key={face.handle} className="rounded-full ring-2 ring-surface">
                  <Avatar user={face} size={28} />
                </span>
              ))}
            </span>
            <span className="text-[15px] text-muted">
              <b className="text-[22px] font-[650] tracking-[-0.02em] text-ink">
                <RollingCount value={followerCount(state, user)} />
              </b>{" "}
              팔로워
            </span>
          </div>
          <span className="text-[15px] text-muted">
            <b className="num text-[22px] font-[650] tracking-[-0.02em] text-ink">{compactCount(followingCount)}</b> 팔로잉
          </span>
        </div>
      </motion.header>

      <p className="max-w-[560px] text-[16px]">{user.bio}</p>
      <div className="mt-5 flex items-center justify-between gap-4">
        {handle === me ? (
          <a href={href({ name: "following" })} className={buttonClass.secondary}>
            팔로잉 {state.following.length}명 보기
          </a>
        ) : (
          <FollowButton handle={handle} following={following} />
        )}
        <Segmented
          id="profile"
          value={tab}
          onChange={(next) => go({ name: "user", handle, tab: next })}
          options={[
            { value: "posts", label: "사진", count: posts.length },
            { value: "collections", label: "모음", count: collections.length },
          ]}
        />
        <span className="hidden w-[120px] md:block" />
      </div>

      <div className="mt-8">
        {tab === "posts" ? (
          posts.length ? (
            <Masonry posts={posts} />
          ) : (
            <Empty text={`${userOf(handle).name} 님이 올린 사진이 아직 없어요`} />
          )
        ) : collections.length ? (
          <div className="grid gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {collections.map((collection) => (
              <CollectionCard key={collection.id} collection={collection} wide />
            ))}
          </div>
        ) : (
          <Empty text="모음이 아직 없어요" />
        )}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-24 text-center text-[17px] text-muted">{text}</p>;
}

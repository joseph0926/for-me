import { motion } from "motion/react";

import { CollectionTile } from "../components/CollectionCard";
import { Masonry } from "../components/Grid";
import { me, users } from "../data";
import { compactCount } from "../format";
import { BackIcon, ShareIcon } from "../icons";
import { enter } from "../motion";
import { back, href } from "../router";
import { followerCount, useStore } from "../store";
import { Avatar, buttonClass, Empty, RollingCount, Segmented, useToast } from "../ui";
import { FollowButton } from "./PostDetail";

// 프로필(r2): 왼쪽 정렬의 아바타 옆 큰 이름과 @아이디, 소개, 겹친 얼굴과 팔로워 수, 화면 폭 팔로우와 정사각 공유, 두 칸 전환과 격자
export function Profile({ handle, tab }: { handle: string; tab: "posts" | "collections" }) {
  const { state } = useStore();
  const toast = useToast();
  const user = users.find((item) => item.handle === handle);
  if (!user) {
    return (
      <div className="pt-16">
        <button onClick={back} className={`${buttonClass.icon} ml-2`} aria-label="뒤로">
          <BackIcon />
        </button>
        <Empty title={`@${handle} 님을 찾지 못했어요`} />
      </div>
    );
  }
  const mine = handle === me;
  const posts = state.posts.filter((post) => post.author === handle);
  const collections = state.collections.filter((collection) => collection.owner === handle);
  // 팔로워 얼굴 셋은 견본 사람 중 이 사람이 아닌 셋
  const faces = users.filter((item) => item.handle !== handle).slice(1, 4);
  const followingCount = mine ? state.following.length : user.following;

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast("프로필 주소를 복사했어요");
    } catch {
      toast("주소를 복사하지 못했어요");
    }
  };

  // 프로필 안의 칸 바꾸기는 같은 화면 안의 전환이라 뒤로 가기 기록을 쌓지 않는다
  const switchTab = (next: "posts" | "collections") => window.location.replace(href({ name: "user", handle, tab: next }));

  return (
    <div className="pb-28">
      <div className="flex h-12 items-center px-1">
        {!mine && (
          <button onClick={back} className={buttonClass.icon} aria-label="뒤로">
            <BackIcon />
          </button>
        )}
      </div>

      <motion.header initial={{ y: 10 }} animate={{ y: 0 }} transition={enter} className="px-6">
        <div className="flex items-center gap-3.5">
          <Avatar user={user} size={64} />
          <div className="min-w-0">
            <h1 className="display truncate">{user.name}</h1>
            <p className="mt-1 text-[15px] text-muted">@{user.handle}</p>
          </div>
        </div>
        <p className="mt-4 text-[16px]">{user.bio}</p>
        <div className="mt-3 flex items-center gap-2.5 text-[14px] text-muted">
          <span className="flex -space-x-2">
            {faces.map((face) => (
              <span key={face.handle} className="rounded-full ring-2 ring-surface">
                <Avatar user={face} size={22} />
              </span>
            ))}
          </span>
          <span>
            <b className="text-[17px] font-[650] text-ink">
              <RollingCount value={followerCount(state, user)} />
            </b>{" "}
            팔로워 · <b className="num text-[17px] font-[650] text-ink">{compactCount(followingCount)}</b> 팔로잉
          </span>
        </div>
        <div className="mt-4 flex gap-2">
          {mine ? (
            <a href={href({ name: "following" })} className={`${buttonClass.secondary} flex-1`}>
              팔로잉 {state.following.length}명의 소식
            </a>
          ) : (
            <FollowButton handle={handle} following={state.following.includes(handle)} wide />
          )}
          <button onClick={share} className={buttonClass.square} aria-label="프로필 공유">
            <ShareIcon size={18} />
          </button>
        </div>
      </motion.header>

      <div className="mt-5 px-6">
        <Segmented
          id="profile"
          value={tab}
          onChange={switchTab}
          options={[
            { value: "posts", label: "사진", count: posts.length },
            { value: "collections", label: "모음", count: collections.length },
          ]}
        />
      </div>

      <div className="px-3 pt-2">
        {tab === "posts" ? (
          posts.length ? (
            <Masonry posts={posts} />
          ) : (
            <Empty title={mine ? "아직 올린 사진이 없어요" : `${user.name} 님이 올린 사진이 아직 없어요`} />
          )
        ) : collections.length ? (
          <div className="grid grid-cols-2 gap-x-2 gap-y-5">
            {collections.map((collection) => (
              <CollectionTile key={collection.id} collection={collection} />
            ))}
          </div>
        ) : (
          <Empty title="모음이 아직 없어요" />
        )}
      </div>
    </div>
  );
}

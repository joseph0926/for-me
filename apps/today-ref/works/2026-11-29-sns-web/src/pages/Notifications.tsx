import { motion } from "motion/react";
import { useEffect, useState } from "react";

import type { Notice } from "../data";
import { relativeTime } from "../format";
import { enter } from "../motion";
import { href } from "../router";
import { userOf, useStore } from "../store";
import { Avatar } from "../ui";

const day = 24 * 60 * 60 * 1000;

function sentence(notice: Notice): string {
  switch (notice.kind) {
    case "save":
      return `내 사진을 '${notice.collectionName}'에 담았어요`;
    case "like":
      return "내 사진을 좋아해요";
    case "reply":
      return `답글: ${notice.text}`;
    case "follow":
      return "나를 팔로우해요";
  }
}

// 누가 무엇을 했는지와 시각. 화면을 열기 전에 온 알림은 떠날 때까지 연두 점이 남는다
export function Notifications() {
  const { state, dispatch } = useStore();
  // 이 화면에 들어온 순간의 기준. 들어오자마자 모두 본 것으로 바꾸지만, 점은 이 값으로 그린다
  const [seenBefore] = useState(state.noticesSeenAt);

  useEffect(() => {
    dispatch({ type: "seeNotices" });
  }, [dispatch, state.notices.length]);

  const now = Date.now();
  const groups = [
    { label: "오늘", items: state.notices.filter((notice) => now - notice.at < day) },
    { label: "이전", items: state.notices.filter((notice) => now - notice.at >= day) },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="mx-auto max-w-[720px] px-4 pb-24 sm:px-6">
      <h1 className="pt-8 pb-4 text-[28px] font-[650] tracking-[-0.03em]">알림</h1>
      {groups.map((group) => (
        <section key={group.label} className="mt-4">
          <h2 className="mb-1 text-[15px] font-[650] text-muted">{group.label}</h2>
          <ul>
            {group.items.map((notice, index) => {
              const actor = userOf(notice.actor);
              const post = state.posts.find((item) => item.id === notice.postId);
              const fresh = notice.at > seenBefore;
              const target = post ? href({ name: "post", id: post.id }) : href({ name: "user", handle: actor.handle, tab: "posts" });
              return (
                <motion.li key={notice.id} layout initial={{ y: 8 }} animate={{ y: 0 }} transition={{ ...enter, delay: Math.min(index, 6) * 0.04 }}>
                  <a href={target} className="-mx-3 flex items-center gap-3 rounded-work px-3 py-3 hover:bg-sunken">
                    <span className={`size-2 shrink-0 rounded-full ${fresh ? "bg-accent" : "bg-transparent"}`} aria-label={fresh ? "새 알림" : undefined} />
                    <Avatar user={actor} size={40} />
                    <span className="min-w-0 flex-1 text-[15px] leading-[1.45]">
                      <b className="font-[650]">{actor.name}</b> <span>{sentence(notice)}</span>
                      <span className="ml-1.5 text-[14px] text-faint">{relativeTime(notice.at)}</span>
                    </span>
                    {post && <img src={post.photos[0].src} alt="" className="size-12 shrink-0 rounded-work object-cover" />}
                  </a>
                </motion.li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

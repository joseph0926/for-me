import { AnimatePresence, motion } from "motion/react";

import { me } from "../data";
import { BellIcon, HomeIcon, PlusIcon, SearchIcon } from "../icons";
import { small } from "../motion";
import { href, type Route } from "../router";
import { unseenNotices, userOf, useStore } from "../store";
import { Avatar, PressButton } from "../ui";

// 화면 끝에 붙지 않고 가운데 떠 있는 작은 아래 탭 막대(r2). 글쓰기만 연두 면이다
export function TabBar({ route, onCompose }: { route: Route; onCompose: () => void }) {
  const { state } = useStore();
  const unseen = unseenNotices(state);

  const tabs = [
    { label: "홈", to: { name: "home", topic: null } as Route, active: route.name === "home" || route.name === "following", icon: <HomeIcon size={22} /> },
    { label: "검색", to: { name: "search", q: "", scope: null } as Route, active: route.name === "search", icon: <SearchIcon size={22} /> },
  ];
  const tail = [
    {
      label: unseen ? `알림 ${unseen}개 새로 옴` : "알림",
      to: { name: "notifications" } as Route,
      active: route.name === "notifications",
      icon: (
        <span className="relative">
          <BellIcon size={22} />
          <AnimatePresence>
            {unseen > 0 && (
              <motion.span
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.5, opacity: 0 }}
                transition={small}
                className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-accent ring-2 ring-raised"
              />
            )}
          </AnimatePresence>
        </span>
      ),
    },
    {
      label: "내 프로필",
      to: { name: "user", handle: me, tab: "posts" } as Route,
      active: route.name === "user" && route.handle === me,
      icon: (
        <span className={`rounded-full ring-2 ring-offset-2 ring-offset-raised ${route.name === "user" && route.handle === me ? "ring-ink" : "ring-transparent"}`}>
          <Avatar user={userOf(me)} size={24} />
        </span>
      ),
    },
  ];

  const link = (tab: (typeof tabs)[number]) => (
    <a
      key={tab.label}
      href={href(tab.to)}
      className={`grid size-11 place-items-center rounded-work transition-colors duration-[120ms] ${tab.active ? "text-ink" : "text-faint"}`}
      aria-current={tab.active ? "page" : undefined}
      aria-label={tab.label}
    >
      {tab.icon}
    </a>
  );

  return (
    <nav aria-label="탭" className="absolute inset-x-0 bottom-3 z-30 flex justify-center">
      <div className="flex items-center gap-1.5 rounded-work bg-raised p-1 shadow-[var(--shadow)] ring-1 ring-line">
        {tabs.map(link)}
        <PressButton onClick={onCompose} className="grid size-11 place-items-center rounded-work bg-accent text-accent-ink" aria-label="올리기">
          <PlusIcon size={22} />
        </PressButton>
        {tail.map(link)}
      </div>
    </nav>
  );
}

export const tabBarHeight = 64;

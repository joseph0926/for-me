import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { me } from "../data";
import { BellIcon, CloseIcon, HomeIcon, PlusIcon, SearchIcon } from "../icons";
import { small } from "../motion";
import { href, type Route, type Scope } from "../router";
import { unseenNotices, userOf, useStore } from "../store";
import { Avatar, buttonClass, PressButton } from "../ui";

// 지금 화면이 프로필이나 모음이면 검색칸에 그 범위를 넣는다(r2 '이 안에서 검색')
function scopeOf(route: Route): Scope | null {
  if (route.name === "user") return { kind: "user", handle: route.handle };
  if (route.name === "collection") return { kind: "collection", id: route.id };
  if (route.name === "search") return route.scope;
  return null;
}

export function Header({ route, onCompose }: { route: Route; onCompose: () => void }) {
  const { state } = useStore();
  const [scrolled, setScrolled] = useState(false);
  const unseen = unseenNotices(state);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const nav = [
    { label: "둘러보기", to: { name: "home", topic: null } as Route, active: route.name === "home" },
    { label: "팔로잉", to: { name: "following" } as Route, active: route.name === "following" },
  ];

  return (
    <header
      className={`sticky top-0 z-30 bg-surface transition-shadow duration-[120ms] ${scrolled ? "shadow-[0_1px_0_var(--line)]" : ""}`}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:h-[72px] sm:gap-6 sm:px-6">
        <a href="#/" className="flex items-center gap-2 text-[22px] font-[650] tracking-[-0.04em]" aria-label="틈 처음으로">
          {/* 연두 면은 '내가 모은 것'에만 쓰므로 로고는 먹색 면이다 */}
          <span className="grid size-7 place-items-center rounded-work bg-ink text-[15px] text-surface">틈</span>
        </a>

        <nav className="hidden items-center gap-1 sm:flex">
          {nav.map((item) => (
            <a
              key={item.label}
              href={href(item.to)}
              className={`relative rounded-work px-3 py-2 text-[15px] font-semibold ${item.active ? "text-ink" : "text-muted hover:text-ink"}`}
            >
              {item.active && <motion.span layoutId="nav-active" transition={small} className="absolute inset-0 rounded-work bg-sunken" />}
              <span className="relative">{item.label}</span>
            </a>
          ))}
        </nav>

        <SearchField
          key={scopeKey(scopeOf(route))}
          scope={scopeOf(route)}
          routeQuery={route.name === "search" ? route.q : ""}
          onSearchPage={route.name === "search"}
        />

        <div className="hidden items-center gap-1 sm:flex">
          <a href={href({ name: "notifications" })} className={`${buttonClass.icon} relative`} aria-label={unseen ? `알림 ${unseen}개 새로 옴` : "알림"}>
            <BellIcon />
            <AnimatePresence>
              {unseen > 0 && (
                <motion.span
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={small}
                  className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-accent ring-2 ring-surface"
                />
              )}
            </AnimatePresence>
          </a>
          <PressButton onClick={onCompose} className={`${buttonClass.primary} ml-1`}>
            <PlusIcon size={18} /> 올리기
          </PressButton>
          <a href={href({ name: "user", handle: me, tab: "posts" })} className="ml-2 rounded-full" aria-label="내 프로필">
            <Avatar user={userOf(me)} size={36} />
          </a>
        </div>
      </div>
    </header>
  );
}

function scopeKey(scope: Scope | null): string {
  if (!scope) return "all";
  return scope.kind === "user" ? `u:${scope.handle}` : `c:${scope.id}`;
}

// 입력을 250ms 멈추면 검색 화면으로 가서 거른다. 검색 화면에서 계속 고치면 기록을 쌓지 않고 주소만 바꾼다
const searchPause = 250;

function SearchField({ scope: routeScope, routeQuery, onSearchPage }: { scope: Scope | null; routeQuery: string; onSearchPage: boolean }) {
  const { state } = useStore();
  const [query, setQuery] = useState(routeQuery);
  // 검색 화면의 '검색어 지우기'처럼 주소에서 검색어가 바뀌면 칸도 따라간다
  const [lastRouteQuery, setLastRouteQuery] = useState(routeQuery);
  if (routeQuery !== lastRouteQuery) {
    setLastRouteQuery(routeQuery);
    setQuery(routeQuery);
  }
  const pause = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pause.current), []);
  // 화면이 정해 준 범위. 지우면 이 칸에서만 전체 검색으로 바뀐다
  const [scope, setScope] = useState(routeScope);

  const scopeLabel =
    scope?.kind === "user"
      ? `@${scope.handle}`
      : scope?.kind === "collection"
        ? (state.collections.find((collection) => collection.id === scope.id)?.name ?? "모음")
        : null;

  const search = (value: string, replace: boolean) => {
    const target = href({ name: "search", q: value.trim(), scope });
    if (replace) window.location.replace(target);
    else window.location.hash = target;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    window.clearTimeout(pause.current);
    search(query, onSearchPage);
  };

  const onChange = (value: string) => {
    setQuery(value);
    window.clearTimeout(pause.current);
    if (!value.trim() && !onSearchPage) return;
    pause.current = window.setTimeout(() => search(value, onSearchPage), searchPause);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && query === "" && scope) setScope(null);
  };

  return (
    <form role="search" onSubmit={submit} className="mx-auto flex h-11 min-w-0 flex-1 items-center gap-2 rounded-work bg-sunken pr-2 pl-3 sm:max-w-[560px]">
      <SearchIcon size={18} className="shrink-0 text-muted" />
      <AnimatePresence initial={false}>
        {scopeLabel && (
          <motion.span
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={small}
            className="flex h-7 max-w-[40%] shrink-0 items-center gap-1 rounded-work bg-raised pr-1 pl-2 text-[14px] font-semibold shadow-sm"
          >
            <span className="truncate">{scopeLabel}</span>
            <button type="button" onClick={() => setScope(null)} className="grid size-5 place-items-center rounded-[3px] text-muted hover:text-ink" aria-label="범위 지우기">
              <CloseIcon size={12} />
            </button>
          </motion.span>
        )}
      </AnimatePresence>
      <input
        value={query}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={scopeLabel ? "이 안에서 검색" : "사진, 사람, 주제 검색"}
        aria-label="검색"
        className="h-full min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-faint"
      />
    </form>
  );
}

export function MobileTabBar({ route, onCompose }: { route: Route; onCompose: () => void }) {
  const { state } = useStore();
  const unseen = unseenNotices(state);
  const tabs = [
    { label: "둘러보기", to: { name: "home", topic: null } as Route, active: route.name === "home" || route.name === "following", icon: <HomeIcon /> },
    { label: "검색", to: { name: "search", q: "", scope: null } as Route, active: route.name === "search", icon: <SearchIcon /> },
  ];
  const tail = [
    {
      label: "알림",
      to: { name: "notifications" } as Route,
      active: route.name === "notifications",
      icon: (
        <span className="relative">
          <BellIcon />
          {unseen > 0 && <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-accent ring-2 ring-surface" />}
        </span>
      ),
    },
    {
      label: "나",
      to: { name: "user", handle: me, tab: "posts" } as Route,
      active: route.name === "user" && route.handle === me,
      icon: <Avatar user={userOf(me)} size={24} />,
    },
  ];
  const link = (tab: (typeof tabs)[number]) => (
    <a
      key={tab.label}
      href={href(tab.to)}
      className={`flex h-14 flex-1 items-center justify-center ${tab.active ? "text-ink" : "text-faint"}`}
      aria-current={tab.active ? "page" : undefined}
      aria-label={tab.label}
    >
      {tab.icon}
    </a>
  );

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(64px+env(safe-area-inset-bottom))] items-start bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_var(--line)] sm:hidden">
      {tabs.map(link)}
      <div className="flex h-14 flex-1 items-center justify-center">
        <PressButton onClick={onCompose} className="grid size-11 place-items-center rounded-work bg-accent text-accent-ink" aria-label="올리기">
          <PlusIcon />
        </PressButton>
      </div>
      {tail.map(link)}
    </nav>
  );
}

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { CollectionCard } from "../components/CollectionCard";
import { Masonry } from "../components/Grid";
import { me, topics, users } from "../data";
import { CloseIcon, SearchIcon } from "../icons";
import { small } from "../motion";
import { href, type Scope } from "../router";
import { userOf, useStore } from "../store";
import { Avatar, buttonClass, StickyHead } from "../ui";

// 입력을 250ms 멈추면 주소의 검색어를 바꿔 거른다. 검색 화면 안의 고침이라 뒤로 가기 기록을 쌓지 않는다
const searchPause = 250;

// 맞는 글자만 굵게
function Marked({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <b className="font-[650] text-ink">{text.slice(at, at + query.length)}</b>
      {text.slice(at + query.length)}
    </>
  );
}

export function Search({ q, scope }: { q: string; scope: Scope | null }) {
  const { state } = useStore();
  const query = q.trim().toLowerCase();

  const inScope =
    scope?.kind === "user"
      ? state.posts.filter((post) => post.author === scope.handle)
      : scope?.kind === "collection"
        ? state.posts.filter((post) => state.collections.find((collection) => collection.id === scope.id)?.postIds.includes(post.id))
        : state.posts.filter((post) => post.author !== me);

  const matches = (text: string) => text.toLowerCase().includes(query);
  const posts = query
    ? inScope.filter((post) => {
        const author = userOf(post.author);
        const topic = topics.find((item) => item.id === post.topic)?.label ?? "";
        return matches(post.caption) || matches(author.name) || matches(author.handle) || matches(topic);
      })
    : inScope;
  const people = query && !scope ? users.filter((user) => user.handle !== me && (matches(user.name) || matches(user.handle))) : [];
  // 검색어가 없을 때 격자 위에 다른 사람이 모은 모음 줄(r1)
  const picked = !query && !scope ? state.collections.filter((collection) => collection.owner !== me) : [];

  return (
    <div className="pb-28">
      <SearchField key={scope ? `${scope.kind}:${scope.kind === "user" ? scope.handle : scope.id}` : "all"} q={q} scope={scope} />

      {picked.length > 0 && (
        <section className="pt-3">
          <h2 className="mb-2.5 px-6 text-[17px] font-[650] tracking-[-0.02em]">사람들이 모은 것</h2>
          <div className="scrollbar-none flex snap-x scroll-px-6 gap-3 overflow-x-auto px-6">
            {picked.map((collection) => (
              <CollectionCard key={collection.id} collection={collection} />
            ))}
          </div>
        </section>
      )}

      {people.length > 0 && (
        <ul className="px-4 pt-3">
          {people.map((user) => (
            <li key={user.handle}>
              <a href={href({ name: "user", handle: user.handle, tab: "posts" })} className="flex items-center gap-3 rounded-work px-2 py-2 active:bg-sunken">
                <Avatar user={user} size={40} />
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium">
                    <Marked text={user.name} query={query} />
                  </span>
                  <span className="block text-[14px] text-muted">
                    @<Marked text={user.handle} query={query} />
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {/* 검색어가 없을 때는 위 '사람들이 모은 것'과 같은 묶음 제목, 검색 중에는 맞는 장수 */}
      {query ? (
        <p className="px-6 pt-7 pb-2.5 text-[14px] text-muted">
          <span className="num font-semibold text-ink">{posts.length}</span>장
        </p>
      ) : (
        <h2 className="px-6 pt-7 pb-2.5 text-[17px] font-[650] tracking-[-0.02em]">새로 올라온 사진</h2>
      )}
      {posts.length ? (
        <div className="px-3">
          <Masonry key={`${q}-${scope ? JSON.stringify(scope) : "all"}`} posts={posts} appear={false} />
        </div>
      ) : (
        <div className="py-16 text-center">
          <p className="text-[16px] text-muted">맞는 사진이 없어요</p>
          <button onClick={() => window.location.replace(href({ name: "search", q: "", scope }))} className={`${buttonClass.secondary} mt-4`}>
            검색어 지우기
          </button>
        </div>
      )}
    </div>
  );
}

// 위 검색칸. 모음 화면에서 '이 안에서 검색'으로 오면 칸 안에 그 범위가 들어간다(r2)
function SearchField({ q, scope }: { q: string; scope: Scope | null }) {
  const { state } = useStore();
  const [query, setQuery] = useState(q);
  // '검색어 지우기'처럼 주소에서 검색어가 바뀌면 칸도 따라간다
  const [lastQ, setLastQ] = useState(q);
  if (q !== lastQ) {
    setLastQ(q);
    setQuery(q);
  }
  const pause = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pause.current), []);

  const scopeLabel =
    scope?.kind === "user"
      ? `@${scope.handle}`
      : scope?.kind === "collection"
        ? (state.collections.find((collection) => collection.id === scope.id)?.name ?? "모음")
        : null;

  const search = (value: string, nextScope: Scope | null) => window.location.replace(href({ name: "search", q: value.trim(), scope: nextScope }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    window.clearTimeout(pause.current);
    search(query, scope);
    // 휴대폰 키보드를 내린다
    (document.activeElement as HTMLElement | null)?.blur();
  };

  const onChange = (value: string) => {
    setQuery(value);
    window.clearTimeout(pause.current);
    pause.current = window.setTimeout(() => search(value, scope), searchPause);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && query === "" && scope) search("", null);
  };

  return (
    <StickyHead className="px-3 pt-2 pb-2">
      <form role="search" onSubmit={submit} className="flex h-11 items-center gap-2 rounded-work bg-sunken pr-1.5 pl-3">
        <SearchIcon size={18} className="shrink-0 text-muted" />
        <AnimatePresence initial={false}>
          {scopeLabel && (
            <motion.span
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={small}
              className="flex h-7 max-w-[45%] shrink-0 items-center gap-1 rounded-work bg-raised pr-1 pl-2 text-[14px] font-semibold shadow-sm"
            >
              <span className="truncate">{scopeLabel}</span>
              <button type="button" onClick={() => search(query, null)} className="grid size-6 place-items-center rounded-[3px] text-muted" aria-label="범위 지우기">
                <CloseIcon size={12} />
              </button>
            </motion.span>
          )}
        </AnimatePresence>
        <input
          value={query}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          enterKeyHint="search"
          placeholder={scopeLabel ? "이 안에서 검색" : "사진, 사람, 주제 검색"}
          aria-label="검색"
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] placeholder:text-faint"
        />
        {query && (
          <button type="button" onClick={() => onChange("")} className="grid size-8 place-items-center rounded-work text-muted" aria-label="검색어 지우기">
            <CloseIcon size={16} />
          </button>
        )}
      </form>
    </StickyHead>
  );
}

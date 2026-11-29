import { Masonry } from "../components/Grid";
import { topics, users } from "../data";
import { href, type Scope } from "../router";
import { userOf, useStore } from "../store";
import { Avatar, buttonClass } from "../ui";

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
        : state.posts;

  const matches = (text: string) => text.toLowerCase().includes(query);
  const posts = query
    ? inScope.filter((post) => {
        const author = userOf(post.author);
        const topic = topics.find((item) => item.id === post.topic)?.label ?? "";
        return matches(post.caption) || matches(author.name) || matches(author.handle) || matches(topic);
      })
    : inScope;
  const people = query && !scope ? users.filter((user) => matches(user.name) || matches(user.handle)) : [];

  const scopeName =
    scope?.kind === "user" ? `@${scope.handle}` : scope?.kind === "collection" ? state.collections.find((collection) => collection.id === scope.id)?.name : null;

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 sm:px-6">
      <h1 className="pt-8 pb-1 text-[28px] font-[650] tracking-[-0.03em]">{q ? `'${q}'` : "모든 사진"}</h1>
      <p className="mb-6 text-[15px] text-muted">
        {scopeName ? `${scopeName} 안에서 ` : ""}
        <span className="num">{posts.length}</span>장
      </p>

      {people.length > 0 && (
        <ul className="mb-8 flex flex-wrap gap-2">
          {people.map((user) => (
            <li key={user.handle}>
              <a href={href({ name: "user", handle: user.handle, tab: "posts" })} className="flex items-center gap-2.5 rounded-work bg-sunken py-2 pr-4 pl-2 hover:brightness-95">
                <Avatar user={user} size={32} />
                <span className="text-[15px] font-medium">
                  <Marked text={user.name} query={query} />
                </span>
                <span className="text-[14px] text-muted">
                  @<Marked text={user.handle} query={query} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {posts.length ? <Masonry key={`${q}-${scopeName}`} posts={posts} appear={false} /> : (
        <div className="py-20 text-center">
          <p className="text-[17px] text-muted">맞는 사진이 없어요</p>
          <button onClick={() => window.location.replace(href({ name: "search", q: "", scope }))} className={`${buttonClass.secondary} mt-4`}>
            검색어 지우기
          </button>
        </div>
      )}
    </div>
  );
}

import { findPost, kindLabel, topicLabel } from "../data";
import { formatDate } from "../format";
import { RevisionBox } from "../components/RevisionBox";
import { TocInline, TocSide } from "../components/Toc";
import { href, noFilters } from "../router";
import { StageLabel, Subscribe } from "../ui";

// 글 끝과 없는 글 화면의 '글 목록으로'는 같은 글자 링크 하나로 보인다
function BackToList() {
  return (
    <a
      href={href({ name: "writing", filters: noFilters })}
      className="press inline-flex h-11 items-center text-[15px] text-muted underline decoration-1 underline-offset-4 hover:text-ink"
    >
      글 목록으로
    </a>
  );
}

export function PostPage({ id }: { id: string }) {
  const post = findPost(id);
  if (!post) {
    return (
      <div className="mx-auto max-w-[680px] px-5 py-32 text-center">
        <p className="text-[20px]">찾는 글이 없습니다.</p>
        <p className="mt-1 text-muted">지웠거나 주소가 바뀌었을 수 있습니다.</p>
        <div className="mt-6">
          <BackToList />
        </div>
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-[1280px] px-5 pt-8 pb-24 sm:px-8 sm:pt-14">
      <div className="grid gap-x-20 xl:grid-cols-[minmax(0,680px)_220px] xl:justify-center">
        {/* r1 글 머리: 종류와 고친 정도 머리말, 큰 제목과 부제, 가는 선 아래 주제와 처음 쓴 날, 마지막으로 고친 날 */}
        <header className="xl:col-start-1">
          <p className="flex flex-wrap items-center gap-x-3 text-[14px]">
            {/* 연재 이름과 회차는 위 줄 가운데(r4)가 보여 주므로 머리말에는 종류만 둔다 */}
            <span className="font-semibold text-accent">
              {kindLabel(post.kind)}
            </span>
            <span className="text-muted">
              <StageLabel post={post} />
            </span>
          </p>
          <h1 id="post-title" className="post-title mt-4">
            {post.title}
          </h1>
          <p className="mt-3 text-[19px] leading-snug text-muted sm:text-[21px]">
            {post.sub}
          </p>
          <div className="mt-8 flex flex-wrap items-start justify-between gap-4 border-t border-line pt-4 text-[14px]">
            <a
              href={href({
                name: "writing",
                filters: { ...noFilters, topic: post.topic },
              })}
              className="press text-accent hover:underline hover:underline-offset-4"
            >
              {topicLabel(post.topic)}
            </a>
            <dl className="num grid grid-cols-[auto_auto] gap-x-3 text-right text-faint">
              <dt>처음 쓴 날</dt>
              <dd className="text-muted">{formatDate(post.written)}</dd>
              <dt>마지막으로 고친 날</dt>
              <dd className="text-muted">{formatDate(post.revised)}</dd>
            </dl>
          </div>
          <div className="xl:hidden">
            <TocInline blocks={post.blocks} />
          </div>
        </header>

        <div className="mt-10 xl:col-start-1 xl:row-start-2">
          <div className="prose-body">
            {post.blocks.map((b, i) => {
              switch (b.t) {
                case "p":
                  return <p key={i}>{b.text}</p>;
                case "h2":
                  return (
                    <h2 key={i} id={b.id}>
                      {b.text}
                    </h2>
                  );
                case "h3":
                  return (
                    <h3 key={i} id={b.id}>
                      {b.text}
                    </h3>
                  );
                case "quote":
                  return (
                    <blockquote key={i}>
                      <p>{b.text}</p>
                      {b.by && <cite>{b.by}</cite>}
                    </blockquote>
                  );
                case "revision":
                  return <RevisionBox key={i} />;
              }
            })}
          </div>

          <div className="mt-14">
            <BackToList />
          </div>

          <div className="mt-24">
            <Subscribe id="post-subscribe" />
          </div>
        </div>

        <aside className="hidden xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:block xl:pt-[220px]">
          <TocSide blocks={post.blocks} />
        </aside>
      </div>
    </article>
  );
}

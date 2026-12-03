import { byRevised, posts, writer } from "../data";
import { Arrow, StageMark } from "../icons";
import { href, noFilters } from "../router";
import { MetaLine, PostLink, Subscribe } from "../ui";

// r1 홈: 큰 소개 문장(이름만 진하게), 그 아래 긴 글(넓은 왼쪽 단)과 메모(오른쪽 표시 줄 목록)
export function Home() {
  const long = posts.filter((p) => p.kind !== "memo").sort(byRevised);
  const memos = posts.filter((p) => p.kind === "memo").sort(byRevised);
  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 sm:pt-20">
      <section className="max-w-[920px]">
        <h1 className="lede">
          <span className="font-semibold">{writer.name}</span>
          <span>{writer.intro}</span>
        </h1>
        <p className="mt-6 text-[18px] text-muted sm:text-[20px]">
          {writer.role}입니다.
        </p>
        <p className="mt-1 text-[18px] text-muted sm:text-[20px]">
          {writer.note}
        </p>
      </section>

      <section className="mt-20 sm:mt-28" aria-labelledby="home-desk">
        <h2
          id="home-desk"
          className="text-[30px] tracking-[-0.02em] sm:text-[36px]"
        >
          고침표
        </h2>
        <p className="mt-2 max-w-[720px] text-[16px] text-muted">
          글마다 고친 정도를 적어 둡니다. 초교는 처음 펼친 생각, 재교는 한 번
          고친 글, 교료는 더 고치지 않을 글입니다.{" "}
          <a
            href={href({ name: "writing", filters: noFilters })}
            className="press inline-flex items-center gap-1 text-accent hover:underline hover:underline-offset-4"
          >
            글 목록
            <Arrow />
          </a>
        </p>

        <div className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-20">
          <div>
            <a
              href={href({
                name: "writing",
                filters: { ...noFilters, kind: "essay" },
              })}
              className="press inline-flex items-center gap-1.5 text-[17px] font-semibold hover:text-accent"
            >
              에세이와 연재
              <Arrow />
            </a>
            <p className="mt-1 text-[15px] text-muted">
              하고 싶은 말이 분명한 긴 글
            </p>
            <ul className="mt-8 space-y-10">
              {long.map((p) => (
                <li key={p.id}>
                  <PostLink post={p} className="group block">
                    <h3 className="text-[20px] leading-snug font-semibold group-hover:text-accent sm:text-[22px]">
                      {p.title}
                    </h3>
                    <p className="mt-1.5 text-[16px] text-muted">{p.sub}</p>
                  </PostLink>
                  <div className="mt-2">
                    <MetaLine post={p} />
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <a
              href={href({
                name: "writing",
                filters: { ...noFilters, kind: "memo" },
              })}
              className="press inline-flex items-center gap-1.5 text-[17px] font-semibold hover:text-accent"
            >
              메모
              <Arrow />
            </a>
            <p className="mt-1 text-[15px] text-muted">
              아직 다 모르는 것을 짧게 적은 글
            </p>
            <ul className="mt-8 space-y-6">
              {memos.map((p) => (
                <li key={p.id}>
                  <PostLink post={p} className="group flex gap-3">
                    <StageMark
                      stage={p.stage}
                      className="mt-[5px] shrink-0 text-accent"
                    />
                    <span className="text-[17px] leading-snug group-hover:text-accent">
                      {p.title}
                    </span>
                  </PostLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <div className="mt-28">
        <Subscribe id="home-subscribe" />
      </div>
    </div>
  );
}

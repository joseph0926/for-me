import { motion } from "motion/react";

import {
  byRevised,
  kinds,
  posts,
  stages,
  topics,
  type Kind,
  type Stage,
  type TopicId,
} from "../data";
import { Shelf, StageMark } from "../icons";
import { indicator } from "../motion";
import { go, href, noFilters, type Filters } from "../router";
import { MetaLine, PostLink, PrimaryButton } from "../ui";

// r1 글 목록: 글 수를 붙인 큰 제목, 주제 글자 링크와 '고친 정도', '종류' 두 고르기 칸
export function Writing({ filters }: { filters: Filters }) {
  const list = posts
    .filter(
      (p) =>
        (!filters.topic || p.topic === filters.topic) &&
        (!filters.stage || p.stage === filters.stage) &&
        (!filters.kind || p.kind === filters.kind),
    )
    .sort(byRevised);
  const set = (next: Partial<Filters>) =>
    go({ name: "writing", filters: { ...filters, ...next } });
  const any = filters.topic || filters.stage || filters.kind;

  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 sm:pt-16">
      <p className="num text-[17px] text-accent" aria-live="polite">
        {list.length}
        <span className="sr-only">편</span>
      </p>
      <h1 className="text-[44px] leading-tight tracking-[-0.02em] sm:text-[64px]">
        글 목록
      </h1>
      <p className="mt-3 max-w-[760px] text-[18px] text-muted sm:text-[22px]">
        다 고친 글과 아직 고치는 글을 함께 둡니다. 표시가 찰수록 여러 번 고친
        글입니다.
      </p>

      <div className="mt-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <nav
          aria-label="주제"
          className="flex flex-wrap items-center gap-x-1 gap-y-1"
        >
          <span className="mr-2 text-[14px] font-semibold">주제</span>
          {[{ id: null, label: "전체" }, ...topics].map((t) => {
            const on = filters.topic === t.id;
            return (
              <a
                key={t.label}
                href={href({
                  name: "writing",
                  filters: { ...filters, topic: t.id as TopicId | null },
                })}
                aria-current={on ? "true" : undefined}
                className={`press relative rounded-work px-2 py-1.5 text-[15px] hover:text-ink ${on ? "text-ink" : "text-muted"}`}
              >
                {t.label}
                {/* 목록은 바로 바뀌고, 바뀌었다는 표시는 누른 주제 쪽 밑줄이 옮겨 가며 보여 준다 */}
                {on && (
                  <motion.span
                    layoutId="topic-underline"
                    transition={indicator}
                    aria-hidden
                    className="absolute inset-x-2 bottom-0.5 h-0.5 bg-accent"
                  />
                )}
              </a>
            );
          })}
        </nav>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <label className="sr-only" htmlFor="filter-stage">
            고친 정도
          </label>
          <select
            id="filter-stage"
            value={filters.stage ?? ""}
            onChange={(e) =>
              set({
                stage: e.target.value
                  ? (Number(e.target.value) as Stage)
                  : null,
              })
            }
            className="select-box h-10 min-w-0 rounded-work border border-line bg-surface pr-9 pl-3 text-[15px] sm:w-[200px]"
          >
            <option value="">모든 고친 정도</option>
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}: {s.hint}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="filter-kind">
            종류
          </label>
          <select
            id="filter-kind"
            value={filters.kind ?? ""}
            onChange={(e) =>
              set({ kind: (e.target.value || null) as Kind | null })
            }
            className="select-box h-10 min-w-0 rounded-work border border-line bg-surface pr-9 pl-3 text-[15px] sm:w-[160px]"
          >
            <option value="">모든 종류</option>
            {kinds.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="mt-20 flex flex-col items-center text-center">
          <Shelf className="text-faint" />
          <p className="mt-4 text-[18px]">
            다른 조건을 골라 보세요. 이 조건에 맞는 글은 아직 없습니다.
          </p>
          <PrimaryButton
            className="mt-5"
            onClick={() => go({ name: "writing", filters: noFilters })}
          >
            조건 지우기
          </PrimaryButton>
        </div>
      ) : (
        <ul className="mt-12 grid gap-x-12 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => (
            <li key={p.id} className="flex gap-3">
              <StageMark
                stage={p.stage}
                className="mt-[7px] shrink-0 text-accent"
              />
              <div className="min-w-0">
                <PostLink post={p} className="group block">
                  <h2
                    className={`line-clamp-2 leading-snug group-hover:text-accent ${p.kind === "memo" ? "text-[18px]" : "text-[20px] font-semibold"}`}
                  >
                    {p.title}
                  </h2>
                  <p className="mt-1.5 line-clamp-2 text-[15px] text-muted">
                    {p.sub}
                  </p>
                </PostLink>
                <div className="mt-2">
                  {/* 고친 정도는 왼쪽 표시가 이미 보여 주므로 한 줄에서는 이름만 붙인다 */}
                  <MetaLine post={p} showStage={false} stageName />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {any && list.length > 0 && (
        <p className="mt-16 text-[15px] text-muted">
          <a
            href={href({ name: "writing", filters: noFilters })}
            className="press underline decoration-1 underline-offset-4 hover:text-ink"
          >
            조건 지우고 모든 글 보기
          </a>
        </p>
      )}
    </div>
  );
}

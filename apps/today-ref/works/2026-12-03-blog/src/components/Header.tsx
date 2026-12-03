import { useEffect, useState } from "react";

import { findPost } from "../data";
import { href, noFilters, type Route } from "../router";
import { LikeButton, ShareButton } from "../ui";
import { SectionStrip } from "./Toc";

const nav = [
  {
    name: "writing",
    label: "글 목록",
    to: href({ name: "writing", filters: noFilters }),
  },
  { name: "archive", label: "전체 글", to: href({ name: "archive" }) },
  { name: "subscribe", label: "구독", to: href({ name: "subscribe" }) },
] as const;

function SeriesLabel({ name, no }: { name: string; no: number }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-[14px]">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-accent">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />
        {/* 휴대폰 위 줄에는 자리가 모자라 점만 남기고 이름은 읽어 준다 */}
        <span className="sr-only sm:not-sr-only">연재 중</span>
      </span>
      <span className="truncate text-muted">
        {name} | <span className="num">{no}</span>화
      </span>
    </span>
  );
}

// 맨 위에서는 경계가 없고, 내리면 머리 아래에 옅은 그림자가 생긴다
function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 4);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return scrolled;
}

// 위 줄. 글 화면에서는 r4처럼 가운데에 연재 이름과 회차, 오른쪽에 좋아요 수와 공유를 둔다.
export function Header({ route }: { route: Route }) {
  const post = route.name === "post" ? findPost(route.id) : undefined;
  const scrolled = useScrolled();
  return (
    <header
      className={`sticky top-0 z-40 bg-surface transition-shadow duration-[120ms] ease-out ${scrolled ? "shadow-[0_8px_16px_-12px_rgb(0_0_0/0.22)]" : ""}`}
    >
      <div className="relative z-10 bg-surface">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-3 px-5 sm:gap-4 sm:px-8">
          <a
            href="#/"
            className="press shrink-0 text-[18px] font-semibold tracking-[-0.01em]"
          >
            고침표
          </a>
          {post ? (
            <>
              <div className="flex min-w-0 flex-1 justify-center">
                {post.series && <SeriesLabel {...post.series} />}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <LikeButton id={post.id} />
                <ShareButton />
              </div>
            </>
          ) : (
            <nav
              aria-label="블로그"
              className="ml-auto flex items-center gap-1 sm:gap-2"
            >
              {nav.map((n) => {
                const current = route.name === n.name;
                return (
                  <a
                    key={n.name}
                    href={n.to}
                    aria-current={current ? "page" : undefined}
                    className={`press rounded-work px-2.5 py-2 text-[15px] hover:text-ink ${current ? "bg-sunken text-ink" : "text-muted"}`}
                  >
                    {n.label}
                  </a>
                );
              })}
            </nav>
          )}
        </div>
      </div>
      {post && <SectionStrip key={post.id} blocks={post.blocks} />}
    </header>
  );
}

import { motion } from "motion/react";
import { type MouseEvent, useEffect, useSyncExternalStore } from "react";

import { CasePage, MissingCase } from "./CasePage";
import { findProject, person } from "./data";
import { Hero } from "./Hero";
import { pageEnter } from "./motion";
import { lastLeftRoute, parseRoute, type Route, routeHref, savedScroll, useHash } from "./route";
import { WorkList, workRowId } from "./WorkList";

export function App() {
  const hash = useHash();
  const route = parseRoute(hash);
  useScrollForRoute(hash);

  const pageKey = route.page === "case" ? route.slug : "home";
  const project = route.page === "case" ? findProject(route.slug) : undefined;
  // 처음 연 쪽은 바로 보인다(숨긴 탭에서 열어도 글이 비지 않게). 쪽을 옮길 때만 흐려졌다 나타난다.
  const firstPage = lastLeftRoute() === null;

  return (
    <>
      <Header route={route} />
      <motion.main key={pageKey} initial={firstPage ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={pageEnter}>
        {route.page === "home" ? (
          <>
            <Hero />
            <Intro />
            <WorkList />
            <Contact />
          </>
        ) : project ? (
          <CasePage project={project} />
        ) : (
          <MissingCase />
        )}
      </motion.main>
      <footer className="mx-auto max-w-[calc(1280px+12vw)] px-[6vw] py-8 text-[13px] text-muted">
        © 2026 {person.name}. 이 사이트의 인물, 회사, 작업은 모두 가상입니다.
      </footer>
    </>
  );
}

// 주소가 바뀌면 그 쪽의 자리로 창을 옮긴다(브라우저 스크롤이라는 바깥 상태와 주소를 맞춤).
function useScrollForRoute(hash: string) {
  useEffect(() => {
    if (!returnFromCase(hash)) scrollToRoute(hash);
  }, [hash]);
}

// 상세에서 홈으로 돌아오면 떠날 때 보던 자리로 옮기고(처음 들른 주소면 그 작업 줄을 가운데로), 방금 본 줄에 옅은 면을 1초 둔다
function returnFromCase(hash: string) {
  const left = lastLeftRoute();
  if (parseRoute(hash).page !== "home" || left?.page !== "case") return false;
  const row = document.getElementById(workRowId(left.slug));
  const saved = savedScroll(hash);
  if (saved !== undefined) window.scrollTo(0, saved);
  else if (row) row.scrollIntoView({ block: "center" });
  else return false;
  if (row) flashRow(row);
  return true;
}

function flashRow(row: HTMLElement) {
  const tone = getComputedStyle(row).getPropertyValue("--backdrop").trim();
  row.animate(
    [{ backgroundColor: tone }, { backgroundColor: tone, offset: 0.85 }, { backgroundColor: "transparent" }],
    { duration: 1200 },
  );
}

function scrollToRoute(hash: string) {
  const route = parseRoute(hash);
  if (route.page === "home" && route.section !== "top") {
    document.getElementById(route.section)?.scrollIntoView();
    return;
  }
  window.scrollTo(0, 0);
}

// 이미 같은 주소면 hashchange가 일어나지 않으므로, 메뉴를 다시 눌렀을 때 직접 그 자리로 옮긴다
function scrollIfSameHash(event: MouseEvent<HTMLAnchorElement>) {
  const href = event.currentTarget.getAttribute("href") ?? "";
  if (href !== window.location.hash && !(href === "#/" && window.location.hash === "")) return;
  event.preventDefault();
  scrollToRoute(href);
}

function Header({ route }: { route: Route }) {
  const onCase = route.page === "case";
  const scrolled = useScrolled();
  return (
    <header
      className={`fixed inset-x-0 top-0 z-20 bg-surface px-[6vw] py-5 transition-shadow duration-[120ms] ${scrolled ? "shadow-[0_8px_16px_-14px_rgb(0_0_0/0.4)]" : ""}`}
    >
      <div className="mx-auto flex max-w-[1280px] items-center justify-between">
        <a href={routeHref({ page: "home", section: "top" })} onClick={scrollIfSameHash} className="font-title text-xl">
          {person.name}
        </a>
        <nav aria-label="주요 메뉴" className="flex gap-8 text-[15px] font-bold">
          <a
            href={routeHref({ page: "home", section: "work" })}
            onClick={scrollIfSameHash}
            aria-current={onCase ? "page" : undefined}
            className="relative hover:text-accent"
          >
            작업
            {onCase && <span aria-hidden className="absolute -bottom-2 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent" />}
          </a>
          <a href={routeHref({ page: "home", section: "contact" })} onClick={scrollIfSameHash} className="hover:text-accent">
            연락
          </a>
        </nav>
      </div>
    </header>
  );
}

// r1의 두 단 소개: 왼쪽 큰 문장, 오른쪽 짧은 문단과 연락으로 가는 버튼
function Intro() {
  return (
    <section aria-label="소개" className="mx-auto grid max-w-[calc(1280px+12vw)] gap-10 px-[6vw] pt-28 md:grid-cols-[1.7fr_1fr] md:gap-20 md:px-[12vw]">
      <p className="text-2xl leading-snug md:text-[32px]">{person.intro}</p>
      <div>
        <p className="leading-[1.75] text-muted">{person.introDetail}</p>
        <a
          href={routeHref({ page: "home", section: "contact" })}
          onClick={scrollIfSameHash}
          className="mt-8 inline-block rounded-work bg-ink px-5 py-3 text-[15px] font-bold text-surface transition-[background-color,color,scale] duration-[120ms] hover:bg-accent hover:text-on-accent active:scale-95"
        >
          연락하기
        </a>
      </div>
    </section>
  );
}

// r7의 끝: 큰 질문 한 줄과 가는 선 위 네 칸
function Contact() {
  const cells = [
    { label: "이메일", value: <a href={`mailto:${person.email}`} className="text-accent hover:underline">{person.email}</a> },
    { label: "답장", value: person.replyTime },
    { label: "사는 곳", value: person.place },
    { label: "일 받는 시기", value: person.available },
  ];

  return (
    <section id="contact" aria-labelledby="contact-title" className="mx-auto max-w-[calc(1280px+12vw)] scroll-mt-20 px-[6vw] py-28">
      <h2 id="contact-title" className="font-title text-[38px] leading-[1.1] md:text-[72px]">
        같이 만들 화면이 있나요?
      </h2>
      <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-muted">
        무엇을 만들고 싶은지 알려 주시면, 어떻게 접근할지 답장으로 적어 보내 드립니다.
      </p>
      <dl className="mt-16 grid gap-x-10 gap-y-8 border-t border-line pt-8 sm:grid-cols-2 lg:grid-cols-4">
        {cells.map((cell) => (
          <div key={cell.label}>
            <dt className="text-[13px] font-bold text-muted">{cell.label}</dt>
            <dd className="mt-2 text-lg">{cell.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// 창을 조금이라도 내렸는지. 위 메뉴 아래 그림자를 켜는 데만 쓴다.
function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

function useScrolled() {
  return useSyncExternalStore(subscribeScroll, () => window.scrollY > 0);
}

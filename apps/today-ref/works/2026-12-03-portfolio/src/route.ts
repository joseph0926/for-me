import { useSyncExternalStore } from "react";

// 주소의 해시가 지금 쪽을 정한다. 새로 고쳐도, states.json의 path로 바로 열어도 같은 쪽이 나온다.
//   #/            홈 맨 위
//   #/work        홈의 작업 목록
//   #/contact     홈의 연락
//   #/work/<slug> 작업 상세
export type Route =
  | { page: "home"; section: "top" | "work" | "contact" }
  | { page: "case"; slug: string };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "");
  const caseMatch = path.match(/^\/work\/([a-z0-9-]+)$/);
  if (caseMatch) return { page: "case", slug: caseMatch[1] };
  if (path === "/work") return { page: "home", section: "work" };
  if (path === "/contact") return { page: "home", section: "contact" };
  return { page: "home", section: "top" };
}

export function routeHref(route: Route) {
  if (route.page === "case") return `#/work/${route.slug}`;
  return route.section === "top" ? "#/" : `#/${route.section}`;
}

// 주소마다 떠날 때의 스크롤 위치와, 마지막으로 떠난 주소를 남긴다. 상세에서 돌아오면 보던 자리로 옮기는 데 쓴다.
// React의 구독보다 먼저 등록되어 새 쪽을 그리기 전(문서 높이가 바뀌기 전)의 위치를 읽는다.
// 작업 주소는 같은 id의 요소가 없어 브라우저가 스스로 스크롤하지 않으므로 이때의 scrollY가 떠난 쪽의 위치다.
const scrollByHash = new Map<string, number>();
let lastLeftHash: string | null = null;

window.addEventListener("hashchange", (event) => {
  const oldHash = new URL(event.oldURL).hash;
  scrollByHash.set(oldHash, window.scrollY);
  lastLeftHash = oldHash;
});

// 처음 연 뒤 주소가 바뀐 적이 없으면 null
export function lastLeftRoute(): Route | null {
  return lastLeftHash === null ? null : parseRoute(lastLeftHash);
}

export function savedScroll(hash: string): number | undefined {
  return scrollByHash.get(hash);
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function useHash() {
  return useSyncExternalStore(subscribe, () => window.location.hash);
}

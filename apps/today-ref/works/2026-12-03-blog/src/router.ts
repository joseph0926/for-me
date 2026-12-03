import { useEffect, useState } from "react";

import {
  kinds,
  stages,
  topics,
  type Kind,
  type Stage,
  type TopicId,
} from "./data";

// 화면은 모두 주소 # 뒤에 남겨 새로 고침과 뒤로 가기가 되게 한다.
export type Filters = {
  topic: TopicId | null;
  stage: Stage | null;
  kind: Kind | null;
};

export type Route =
  | { name: "home" }
  | { name: "writing"; filters: Filters }
  | { name: "archive" }
  | { name: "post"; id: string }
  | { name: "subscribe" };

export const noFilters: Filters = { topic: null, stage: null, kind: null };

export function parseRoute(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  const params = new URLSearchParams(query);

  if (parts[0] === "writing") {
    const topic = params.get("topic");
    const stage = Number(params.get("stage"));
    const kind = params.get("kind");
    return {
      name: "writing",
      filters: {
        topic: topics.some((t) => t.id === topic) ? (topic as TopicId) : null,
        stage: stages.some((s) => s.id === stage) ? (stage as Stage) : null,
        kind: kinds.some((k) => k.id === kind) ? (kind as Kind) : null,
      },
    };
  }
  if (parts[0] === "archive") return { name: "archive" };
  if (parts[0] === "post" && parts[1]) return { name: "post", id: parts[1] };
  if (parts[0] === "subscribe") return { name: "subscribe" };
  return { name: "home" };
}

export function href(route: Route): string {
  switch (route.name) {
    case "home":
      return "#/";
    case "writing": {
      const params = new URLSearchParams();
      if (route.filters.topic) params.set("topic", route.filters.topic);
      if (route.filters.stage) params.set("stage", String(route.filters.stage));
      if (route.filters.kind) params.set("kind", route.filters.kind);
      const query = params.toString();
      return `#/writing${query ? `?${query}` : ""}`;
    }
    case "archive":
      return "#/archive";
    case "post":
      return `#/post/${route.id}`;
    case "subscribe":
      return "#/subscribe";
  }
}

export function go(route: Route, replace = false) {
  const next = href(route);
  if (replace) window.history.replaceState(null, "", next);
  else window.location.hash = next;
  if (replace) window.dispatchEvent(new HashChangeEvent("hashchange"));
}

// 목록으로 돌아오면 떠날 때의 스크롤 위치로 돌린다. 글과 처음 여는 화면은 맨 위에서 시작한다.
// 위치는 주소가 바뀌는 순간에 저장한다. 스크롤 이벤트는 탭이 가려져 있으면 오지 않는다.
const scrollByPath = new Map<string, number>();

function pathOf(hash: string) {
  return hash.split("?")[0] || "#/";
}

export function useRoute(): { route: Route; hash: string; restoreTo: number } {
  const [state, setState] = useState(() => ({
    hash: window.location.hash,
    restoreTo: 0,
  }));
  useEffect(() => {
    let current = window.location.hash;
    const onChange = () => {
      const next = window.location.hash;
      // 같은 화면 안에서 고르기 칸만 바뀌면 자리를 지킨다
      const samePage = pathOf(next) === pathOf(current);
      scrollByPath.set(pathOf(current), window.scrollY);
      const restoreTo = samePage
        ? window.scrollY
        : (scrollByPath.get(pathOf(next)) ?? 0);
      current = next;
      setState({
        hash: next,
        restoreTo: next.startsWith("#/post/") ? 0 : restoreTo,
      });
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return {
    route: parseRoute(state.hash),
    hash: state.hash,
    restoreTo: state.restoreTo,
  };
}

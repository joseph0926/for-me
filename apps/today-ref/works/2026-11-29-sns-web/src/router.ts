import { useEffect, useState } from "react";

import { topics, type TopicId } from "./data";

// 화면은 모두 주소 # 뒤에 남겨 새로 고침과 뒤로 가기가 되게 한다.
export type Scope = { kind: "user"; handle: string } | { kind: "collection"; id: string };

export type Route =
  | { name: "home"; topic: TopicId | null }
  | { name: "following" }
  | { name: "post"; id: string }
  | { name: "user"; handle: string; tab: "posts" | "collections" }
  | { name: "collection"; id: string }
  | { name: "notifications" }
  | { name: "search"; q: string; scope: Scope | null };

export function parseRoute(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  const params = new URLSearchParams(query);

  if (parts[0] === "t" && topics.some((t) => t.id === parts[1])) return { name: "home", topic: parts[1] as TopicId };
  if (parts[0] === "following") return { name: "following" };
  if (parts[0] === "p" && parts[1]) return { name: "post", id: parts[1] };
  if (parts[0] === "u" && parts[1]) return { name: "user", handle: parts[1], tab: parts[2] === "collections" ? "collections" : "posts" };
  if (parts[0] === "c" && parts[1]) return { name: "collection", id: parts[1] };
  if (parts[0] === "notifications") return { name: "notifications" };
  if (parts[0] === "search") return { name: "search", q: params.get("q") ?? "", scope: parseScope(params.get("in")) };
  return { name: "home", topic: null };
}

function parseScope(value: string | null): Scope | null {
  if (!value) return null;
  const [kind, id] = value.split(":");
  if (kind === "u" && id) return { kind: "user", handle: id };
  if (kind === "c" && id) return { kind: "collection", id };
  return null;
}

export function href(route: Route): string {
  switch (route.name) {
    case "home":
      return route.topic ? `#/t/${route.topic}` : "#/";
    case "following":
      return "#/following";
    case "post":
      return `#/p/${route.id}`;
    case "user":
      return `#/u/${encodeURIComponent(route.handle)}${route.tab === "collections" ? "/collections" : ""}`;
    case "collection":
      return `#/c/${route.id}`;
    case "notifications":
      return "#/notifications";
    case "search": {
      const params = new URLSearchParams();
      if (route.q) params.set("q", route.q);
      if (route.scope) params.set("in", route.scope.kind === "user" ? `u:${route.scope.handle}` : `c:${route.scope.id}`);
      const query = params.toString();
      return `#/search${query ? `?${query}` : ""}`;
    }
  }
}

export function go(route: Route) {
  window.location.hash = href(route);
}

// 같은 목록으로 돌아오면 떠날 때의 스크롤 위치로 돌려야, 격자 칸에서 커진 사진이 같은 칸으로 돌아간다.
const scrollByHash = new Map<string, number>();

export function useRoute(): { route: Route; hash: string } {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    let current = window.location.hash;
    const onChange = () => {
      scrollByHash.set(current, window.scrollY);
      current = window.location.hash;
      setHash(current);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return { route: parseRoute(hash), hash };
}

export function savedScroll(hash: string): number {
  return scrollByHash.get(hash) ?? 0;
}

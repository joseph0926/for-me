import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef } from "react";

import { Header } from "./components/Header";
import { findPost } from "./data";
import { page, pageFrom } from "./motion";
import { Archive } from "./pages/Archive";
import { Home } from "./pages/Home";
import { PostPage } from "./pages/Post";
import { SubscribePage } from "./pages/SubscribePage";
import { Writing } from "./pages/Writing";
import { useRoute, type Route } from "./router";
import { Toast } from "./ui";

function titleOf(route: Route) {
  switch (route.name) {
    case "home":
      return "고침표";
    case "writing":
      return "글 목록 · 고침표";
    case "archive":
      return "전체 글 · 고침표";
    case "subscribe":
      return "소식지 받기 · 고침표";
    case "post":
      return `${findPost(route.id)?.title ?? "찾는 글이 없습니다"} · 고침표`;
  }
}

export function App() {
  const { route, hash, restoreTo } = useRoute();
  // 고르기 칸만 바뀐 글 목록은 같은 화면으로 두어 다시 올라오지 않게 한다
  const pageKey = hash.split("?")[0] || "#/";
  // 첫 로드의 화면은 올라오는 움직임 없이 바로 보이고, 그다음 화면 전환부터 올라온다.
  // 숨긴 탭처럼 애니메이션이 돌지 않는 곳에서도 첫 화면 글이 opacity 0에 남지 않게 한다.
  const firstPage = useRef(true);
  useEffect(() => {
    firstPage.current = false;
  }, []);

  useLayoutEffect(() => {
    window.scrollTo(0, restoreTo);
    document.title = titleOf(route);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash]);

  return (
    <div className="min-h-dvh">
      <Header route={route} />
      <motion.main
        key={pageKey}
        initial={firstPage.current ? false : pageFrom}
        animate={{ opacity: 1, y: 0 }}
        transition={page}
      >
        {route.name === "home" && <Home />}
        {route.name === "writing" && <Writing filters={route.filters} />}
        {route.name === "archive" && <Archive />}
        {route.name === "subscribe" && <SubscribePage />}
        {route.name === "post" && <PostPage id={route.id} />}
      </motion.main>
      <Toast />
    </div>
  );
}

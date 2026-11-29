import { LayoutGroup, motion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useReducer, useState } from "react";

import { Compose, emptyDraft, type Draft } from "./components/Compose";
import { Header, MobileTabBar } from "./components/Header";
import { SaveMenuProvider } from "./components/SaveMenu";
import { incomingNotices, me } from "./data";
import { page } from "./motion";
import { CollectionPage } from "./pages/CollectionPage";
import { Following, Home } from "./pages/Home";
import { Notifications } from "./pages/Notifications";
import { PostDetail } from "./pages/PostDetail";
import { Profile } from "./pages/Profile";
import { Search } from "./pages/Search";
import { go, savedScroll, useRoute, type Route } from "./router";
import { initialState, reducer, StoreContext, useStore } from "./store";
import { ToastProvider, useToast } from "./ui";

// 열어 둔 동안 알림이 들어오는 간격
const noticeEveryMs = 15000;

export function App() {
  const [state, dispatch] = useReducer(reducer, initialState);

  // 실제 서버 대신, 열어 둔 동안 다른 사람의 반응이 차례로 들어오는 흉내
  useEffect(() => {
    let sent = 0;
    const timer = window.setInterval(() => {
      const next = incomingNotices[sent];
      if (!next) {
        window.clearInterval(timer);
        return;
      }
      sent += 1;
      dispatch({ type: "notice", notice: { ...next, id: `live-${sent}`, at: Date.now() } });
    }, noticeEveryMs);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <StoreContext.Provider value={{ state, dispatch }}>
      <ToastProvider>
        <SaveMenuProvider>
          <Shell />
        </SaveMenuProvider>
      </ToastProvider>
    </StoreContext.Provider>
  );
}

function Shell() {
  const { route, hash } = useRoute();
  const { dispatch } = useStore();
  const toast = useToast();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);

  // 같은 목록으로 돌아오면 떠날 때의 스크롤로, 새 화면이면 맨 위로
  useLayoutEffect(() => {
    window.scrollTo(0, savedScroll(hash));
  }, [hash]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]");
      if (event.key === "n" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        setComposing(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const closeCompose = useCallback(() => setComposing(false), []);
  const publish = useCallback(() => {
    const id = `p-new-${Date.now()}`;
    dispatch({
      type: "publish",
      post: { id, author: me, photos: draft.photos, caption: draft.caption.trim(), topic: draft.topic ?? "still", at: Date.now(), likes: 0, saves: 0, replies: [] },
    });
    setDraft(emptyDraft);
    setComposing(false);
    go({ name: "user", handle: me, tab: "posts" });
    toast("사진을 올렸어요", { label: "보기", run: () => go({ name: "post", id }) });
  }, [dispatch, draft, toast]);

  return (
    <LayoutGroup>
      <Header route={route} onCompose={() => setComposing(true)} />
      <main>
        <motion.div
          key={pageKey(route, hash)}
          // 글 상세는 격자 사진이 이어져 커지는 것이 전환이라 화면 전체는 움직이지 않는다
          initial={route.name === "post" ? false : { y: 8, filter: "blur(2px)" }}
          animate={{ y: 0, filter: "blur(0px)" }}
          transition={page}
        >
          <Page route={route} />
        </motion.div>
      </main>
      <MobileTabBar route={route} onCompose={() => setComposing(true)} />
      <Compose open={composing} draft={draft} onDraft={setDraft} onClose={closeCompose} onPublish={publish} />
    </LayoutGroup>
  );
}

// 둘러보기의 주제 바꾸기와 프로필 탭 바꾸기는 같은 화면 안의 거르기라 화면을 새로 들이지 않는다
function pageKey(route: Route, hash: string): string {
  if (route.name === "home") return "home";
  if (route.name === "user") return `user-${route.handle}`;
  // 검색어를 고칠 때마다 주소가 바뀌어도 결과 화면은 그대로 두고 내용만 바꾼다
  if (route.name === "search") return "search";
  return hash;
}

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case "home":
      return <Home topic={route.topic} />;
    case "following":
      return <Following />;
    case "post":
      return <PostDetail id={route.id} />;
    case "user":
      return <Profile handle={route.handle} tab={route.tab} />;
    case "collection":
      return <CollectionPage id={route.id} />;
    case "notifications":
      return <Notifications />;
    case "search":
      return <Search q={route.q} scope={route.scope} />;
  }
}


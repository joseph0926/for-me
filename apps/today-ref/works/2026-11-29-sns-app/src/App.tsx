import { LayoutGroup, motion } from "motion/react";
import { useCallback, useEffect, useReducer, useState } from "react";

import { Compose, emptyDraft, type Draft } from "./components/Compose";
import { SaveSheetProvider } from "./components/SaveSheet";
import { TabBar } from "./components/TabBar";
import { incomingNotices, me } from "./data";
import { page } from "./motion";
import { go, useRoute, type Route } from "./router";
import { CollectionBar, CollectionPage } from "./screens/CollectionPage";
import { Following, Home } from "./screens/Home";
import { Notifications } from "./screens/Notifications";
import { PostDetail, ReplyBar } from "./screens/PostDetail";
import { Profile } from "./screens/Profile";
import { Search } from "./screens/Search";
import { initialState, reducer, StoreContext, useStore } from "./store";
import { Screen, ToastProvider, useToast } from "./ui";

// 열어 둔 동안 알림이 들어오는 간격
const noticeEveryMs = 15000;

export function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const { route, hash } = useRoute();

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

  // 알림은 아래를 맡은 막대(탭 막대, 답글 칸, 모음 조작 막대) 바로 위에 뜬다
  const toastBottom = route.name === "post" ? 72 : 80;

  return (
    <StoreContext.Provider value={{ state, dispatch }}>
      <div className="absolute inset-0 overflow-hidden bg-surface">
        <ToastProvider bottom={toastBottom}>
          <SaveSheetProvider>
            <Shell route={route} hash={hash} />
          </SaveSheetProvider>
        </ToastProvider>
      </div>
    </StoreContext.Provider>
  );
}

function Shell({ route, hash }: { route: Route; hash: string }) {
  const { dispatch } = useStore();
  const toast = useToast();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);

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
      <Screen key={screenKey(route, hash)} hash={hash}>
        <motion.div
          // 글 상세는 격자 사진이 이어져 커지는 것이 전환이라 화면 전체는 움직이지 않는다
          initial={route.name === "post" ? false : { y: 8, filter: "blur(2px)" }}
          animate={{ y: 0, filter: "blur(0px)" }}
          transition={page}
        >
          <Page route={route} />
        </motion.div>
      </Screen>
      <BottomBar route={route} onCompose={() => setComposing(true)} />
      <Compose open={composing} draft={draft} onDraft={setDraft} onClose={closeCompose} onPublish={publish} />
    </LayoutGroup>
  );
}

// 화면 아래를 맡는 막대는 하나다. 글 상세는 답글 칸, 모음은 조작 막대, 나머지는 탭 막대
function BottomBar({ route, onCompose }: { route: Route; onCompose: () => void }) {
  if (route.name === "post") return <ReplyBar key={route.id} postId={route.id} />;
  if (route.name === "collection") return <CollectionBar id={route.id} />;
  return <TabBar route={route} onCompose={onCompose} />;
}

// 주제 바꾸기와 프로필 칸 바꾸기, 검색어 고치기는 같은 화면 안의 거르기라 화면을 새로 들이지 않는다
function screenKey(route: Route, hash: string): string {
  if (route.name === "home") return "home";
  if (route.name === "user") return `user-${route.handle}`;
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

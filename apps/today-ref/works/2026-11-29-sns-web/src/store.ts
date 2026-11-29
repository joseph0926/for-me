import { createContext, useContext, type Dispatch } from "react";

import {
  initialCollections,
  initialFollowing,
  initialNotices,
  initialPosts,
  me,
  users,
  type Collection,
  type Notice,
  type Post,
  type User,
} from "./data";

// 서버 없이 브라우저 메모리에만 두는 상태. 새로 고치면 견본 상태로 돌아간다.
export interface State {
  posts: Post[];
  collections: Collection[];
  following: string[];
  liked: string[];
  notices: Notice[];
  // 알림 화면을 마지막으로 연 시각. 이보다 늦은 알림이 새 알림이다
  noticesSeenAt: number;
}

export type Action =
  | { type: "like"; postId: string }
  | { type: "reply"; postId: string; text: string }
  | { type: "toggleSave"; postId: string; collectionId: string }
  | { type: "createCollection"; id: string; name: string; postId: string }
  | { type: "follow"; handle: string }
  | { type: "publish"; post: Post }
  | { type: "notice"; notice: Notice }
  | { type: "seeNotices" };

export const initialState: State = {
  posts: initialPosts,
  collections: initialCollections,
  following: initialFollowing,
  liked: [],
  notices: initialNotices,
  noticesSeenAt: Date.now() - 60 * 60 * 1000,
};

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "like": {
      const liked = state.liked.includes(action.postId)
        ? state.liked.filter((id) => id !== action.postId)
        : [...state.liked, action.postId];
      return { ...state, liked };
    }
    case "reply":
      return {
        ...state,
        posts: state.posts.map((post) =>
          post.id === action.postId
            ? { ...post, replies: [...post.replies, { id: `r-${Date.now()}`, author: me, text: action.text, at: Date.now() }] }
            : post,
        ),
      };
    case "toggleSave":
      return {
        ...state,
        collections: state.collections.map((collection) => {
          if (collection.id !== action.collectionId || collection.owner !== me) return collection;
          const has = collection.postIds.includes(action.postId);
          return {
            ...collection,
            postIds: has ? collection.postIds.filter((id) => id !== action.postId) : [action.postId, ...collection.postIds],
          };
        }),
      };
    case "createCollection":
      return {
        ...state,
        collections: [{ id: action.id, owner: me, name: action.name, postIds: [action.postId], followers: 0 }, ...state.collections],
      };
    case "follow": {
      const following = state.following.includes(action.handle)
        ? state.following.filter((handle) => handle !== action.handle)
        : [...state.following, action.handle];
      return { ...state, following };
    }
    case "publish":
      return { ...state, posts: [action.post, ...state.posts] };
    case "notice":
      return { ...state, notices: [action.notice, ...state.notices] };
    case "seeNotices":
      return { ...state, noticesSeenAt: Date.now() };
  }
}

export const StoreContext = createContext<{ state: State; dispatch: Dispatch<Action> } | null>(null);

export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("StoreContext가 없습니다");
  return value;
}

export function userOf(handle: string): User {
  return users.find((user) => user.handle === handle) ?? users[0];
}

export function myCollections(state: State): Collection[] {
  return state.collections.filter((collection) => collection.owner === me);
}

export function isSavedByMe(state: State, postId: string): boolean {
  return myCollections(state).some((collection) => collection.postIds.includes(postId));
}

// 담은 수: 견본의 다른 사람 수에 내가 담았으면 1을 더한다
export function saveCount(state: State, post: Post): number {
  return post.saves + (isSavedByMe(state, post.id) ? 1 : 0);
}

export function likeCount(state: State, post: Post): number {
  return post.likes + (state.liked.includes(post.id) ? 1 : 0);
}

export function followerCount(state: State, user: User): number {
  const followsNow = state.following.includes(user.handle);
  const followedAtStart = initialFollowing.includes(user.handle);
  return user.followers + (followsNow ? 1 : 0) - (followedAtStart ? 1 : 0);
}

export function unseenNotices(state: State): number {
  return state.notices.filter((notice) => notice.at > state.noticesSeenAt).length;
}

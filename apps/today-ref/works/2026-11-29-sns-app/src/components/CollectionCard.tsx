import type { Collection } from "../data";
import { href } from "../router";
import { userOf, useStore } from "../store";
import { Avatar } from "../ui";

// 검색 위 가로 줄의 모음 카드(r1): 사진 한 장, 아래 모음 이름과 작은 아바타와 @아이디
export function CollectionCard({ collection }: { collection: Collection }) {
  const { state } = useStore();
  const cover = state.posts.find((post) => post.id === collection.postIds[0]);
  const owner = userOf(collection.owner);

  return (
    <a href={href({ name: "collection", id: collection.id })} className="block w-[128px] shrink-0 snap-start active:opacity-80">
      <span className="block aspect-[4/5] overflow-hidden rounded-work bg-sunken">
        {cover && <img src={cover.photos[0].src} alt="" draggable={false} className="size-full object-cover" />}
      </span>
      <span className="mt-2 block truncate text-[14px] leading-tight font-[650]">{collection.name}</span>
      <span className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
        <Avatar user={owner} size={16} />
        <span className="num truncate">
          @{owner.handle} · {collection.postIds.length}개
        </span>
      </span>
    </a>
  );
}

// 프로필의 모음 칸. 두 열로 놓고 사진 네 장을 2x2로 붙인다
export function CollectionTile({ collection }: { collection: Collection }) {
  const { state } = useStore();
  const covers = collection.postIds
    .map((id) => state.posts.find((post) => post.id === id))
    .filter((post) => post !== undefined)
    .slice(0, 4);

  return (
    <a href={href({ name: "collection", id: collection.id })} className="block min-w-0 active:opacity-80">
      <span className="grid aspect-square grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-work bg-sunken">
        {[0, 1, 2, 3].map((slot) => {
          const post = covers[slot];
          return post ? <img key={slot} src={post.photos[0].src} alt="" draggable={false} className="size-full object-cover" /> : <span key={slot} className="bg-sunken" />;
        })}
      </span>
      <span className="mt-2 block truncate text-[15px] leading-tight font-[650]">{collection.name}</span>
      <span className="num mt-0.5 block text-[13px] text-muted">{collection.postIds.length}개</span>
    </a>
  );
}

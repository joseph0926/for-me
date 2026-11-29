import type { Collection } from "../data";
import { href } from "../router";
import { userOf, useStore } from "../store";

// 모음마다 사진 세 장을 나란히 붙인 카드(r1 'Cosmos가 선택함')
export function CollectionCard({ collection, wide = false }: { collection: Collection; wide?: boolean }) {
  const { state } = useStore();
  const covers = collection.postIds
    .map((id) => state.posts.find((post) => post.id === id))
    .filter((post) => post !== undefined)
    .slice(0, 3);
  const owner = userOf(collection.owner);

  return (
    <a href={href({ name: "collection", id: collection.id })} className={`group block ${wide ? "w-full" : "w-[300px] shrink-0 sm:w-[360px]"}`}>
      <div className="grid aspect-[12/5] grid-cols-3 gap-0.5 overflow-hidden rounded-work bg-sunken">
        {[0, 1, 2].map((slot) => {
          const post = covers[slot];
          return post ? (
            <img
              key={slot}
              src={post.photos[0].src}
              alt=""
              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <span key={slot} className="bg-sunken" />
          );
        })}
      </div>
      <p className="mt-2.5 truncate text-[16px] font-[650] tracking-[-0.01em]">{collection.name}</p>
      <p className="num text-[14px] text-muted">
        @{owner.handle} · {collection.postIds.length}개
      </p>
    </a>
  );
}

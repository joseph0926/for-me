// 게임 홈. 상점으로 들어가는 칸과, 상점에서 받은 것이 돌아와 보이는 클럽 칸만 둔다(규칙 C6).
import { ItemArt, PlayerCard } from "../art";
import { featuredBundle, getItem, getPlayer, sectionEndsIn } from "../data";
import { Button, Remaining, useShop } from "../ui";
import type { Tab } from "./TopBar";

export function HomeScreen({ onTab }: { onTab: (tab: Tab) => void }) {
  const { state } = useShop();
  const [home, away] = featuredBundle.itemIds.map(getItem);
  const recent = state.recent.slice(0, 4);
  const [best, second, third] = state.clubPlayerIds.map(getPlayer).sort((a, b) => b.rating - a.rating);
  const topPlayers = [second, best, third].filter((player) => player !== undefined);

  return (
    // 넓은 화면에서는 두 칸이 머리줄 아래 화면 높이를 채운다. 아래가 비어 덜 만든 화면처럼 보이지 않게 한다.
    <div className="mx-auto grid max-w-[1320px] gap-4 px-4 pt-6 pb-8 sm:px-8 sm:pt-8 lg:min-h-[calc(100dvh-65px)] lg:grid-cols-[1.4fr_1fr]">
      <section
        aria-labelledby="home-store"
        className="relative flex min-h-[420px] flex-col justify-between overflow-hidden rounded-work p-6 sm:p-8"
        style={{ background: "radial-gradient(70% 120% at 82% 20%, #2a3242 0%, #1a1c21 60%, #15161a 100%)" }}
      >
        {/* 그림을 칸보다 크게 두고 오른쪽과 아래 가장자리에서 잘리게 한다(r1의 꽉 찬 상품 그림, 2026-11-28 사용자 결정).
            왼쪽 글자 아래는 어둡게 덮어 그림 위에서도 읽히게 한다. */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <ItemArt art={away.art} className="absolute top-[6%] right-[-22%] w-[56%] rotate-12" />
          <ItemArt art={home.art} className="absolute top-[30%] right-[2%] w-[80%] max-w-[640px]" />
          <div
            className="absolute inset-0"
            style={{ background: "linear-gradient(90deg, rgba(21, 22, 26, 0.92) 0%, rgba(21, 22, 26, 0.55) 34%, rgba(21, 22, 26, 0) 58%)" }}
          />
        </div>
        <div className="relative">
          <h2 id="home-store" className="font-title text-[28px] text-white">
            상점
          </h2>
          <p className="mt-3 text-[15px] font-bold text-white">{featuredBundle.name}</p>
          <Remaining endsIn={sectionEndsIn.featured} className="mt-1 text-[14px] text-white/80" />
          <p className="mt-4 text-[15px] font-bold text-white">오늘의 상품 8개</p>
          <Remaining endsIn={sectionEndsIn.daily} className="mt-1 text-[14px] text-white/80" />
        </div>
        <Button variant="primary" className="relative self-start" onClick={() => onTab("store")}>
          상점 열기
        </Button>
      </section>

      <section aria-labelledby="home-club" className="flex min-h-[460px] flex-col overflow-hidden rounded-work bg-raised p-6">
        <div className="flex items-baseline justify-between">
          <h2 id="home-club" className="font-title text-[28px]">
            내 클럽
          </h2>
          <span className="text-[14px] text-muted tabular">
            선수 {state.clubPlayerIds.length}명, 아이템 {state.ownedItemIds.length}개
          </span>
        </div>
        <h3 className="mt-5 text-[14px] font-bold text-muted">최근 받은 것</h3>
        {recent.length === 0 ? (
          <p className="mt-2 text-[15px]">아직 없습니다.</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {recent.map((entry) => (
              <li key={entry.key} className="flex h-11 items-center gap-3 border-b border-line text-[15px] last:border-b-0">
                {entry.kind === "player" ? <PlayerLine id={entry.id} /> : <ItemLine id={entry.id} />}
                {!state.seen && <span className="ml-auto text-[12px] font-extrabold text-accent">새로 받음</span>}
              </li>
            ))}
          </ul>
        )}
        <Button className="mt-6 self-start" onClick={() => onTab("club")}>
          클럽 보기
        </Button>
        {/* 클럽에서 가장 높은 선수 세 장을 칸 아래 가장자리에서 잘리게 둔다. 상점 칸의 큰 그림과 짝을 이루고,
            팩에서 더 높은 선수를 받으면 여기서 바로 바뀐다. 장식이라 화면 읽기에서는 뺀다. */}
        <div className="pointer-events-none relative -mx-6 -mb-6 mt-6 min-h-[170px] flex-1 overflow-hidden" aria-hidden="true">
          {/* 넓은 화면에서는 칸이 화면 높이만큼 길어지므로 카드 묶음을 아래 가운데 기준으로 키워 빈 면을 채운다. */}
          <div className="absolute inset-x-0 bottom-0 origin-bottom lg:scale-[1.5]">
          {topPlayers.map((player, index) => {
            const offset = index - 1;
            return (
              <div
                key={`${player.id}-${index}`}
                className="absolute"
                style={{
                  left: `calc(50% - 70px + ${offset * 118}px)`,
                  bottom: offset === 0 ? -28 : -52,
                  transform: `rotate(${offset * 7}deg)`,
                  zIndex: offset === 0 ? 2 : 1,
                }}
              >
                <PlayerCard player={player} />
              </div>
            );
          })}
          </div>
        </div>
      </section>
    </div>
  );
}

function PlayerLine({ id }: { id: string }) {
  const player = getPlayer(id);
  return (
    <>
      <span className="w-7 font-extrabold tabular">{player.rating}</span>
      <span className="w-10 text-muted">{player.position}</span>
      <span className="truncate">{player.name}</span>
    </>
  );
}

function ItemLine({ id }: { id: string }) {
  const item = getItem(id);
  return (
    <>
      <ItemArt art={item.art} className="size-7 shrink-0" />
      <span className="truncate">{item.name}</span>
    </>
  );
}

// 구매 확인 창(r4)과 포인트 충전 창(r8). 뒤 화면을 흐리게 가리고, 바깥을 누르거나 Esc로 닫는다.
// 머리줄의 포인트 + 버튼으로 열면 구매 없이 충전 화면만 보여 준다(purchase가 null).
// 두 화면은 같은 폭의 한 창 안에서 바뀌고, 창 높이만 부드럽게 따라간다.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { CurrencyIcon, ItemArt, PackSleeve } from "../art";
import { currencyName, featuredBundle, getItem, getPack, pointOffers, rarityStyle } from "../data";
import { fade, pop, swap } from "../motion";
import { costOf, purchaseName, type Cost, type Purchase } from "../shop";
import { Button, numberFormat, Price, useShop } from "../ui";

export function ConfirmDialog({
  purchase,
  onCancel,
  onConfirm,
}: {
  purchase: Purchase | null;
  onCancel: () => void;
  onConfirm: (purchase: Purchase) => void;
}) {
  const { state, dispatch } = useShop();
  const [view, setView] = useState<"confirm" | "charge">(purchase ? "confirm" : "charge");
  const cost = purchase ? costOf(purchase, state) : null;
  const missing = cost ? cost.amount - state.balance[cost.currency] : 0;

  return (
    // 뒤 게임 화면을 8px 흐리게 하고 검정 40%로 덮는다(tastepin 게임 상점 모달 값). 덮개 자체를 누르면 닫는다.
    <motion.div
      {...fade}
      className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4 backdrop-blur-[8px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <motion.div
        {...pop}
        layout
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-[560px] overflow-hidden rounded-work border border-line bg-raised shadow-[0_24px_60px_rgb(0_0_0/0.5)]"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={view} {...swap} layout="position">
            {purchase && cost && view === "confirm" ? (
              <ConfirmView
                purchase={purchase}
                cost={cost}
                balance={state.balance[cost.currency]}
                missing={missing}
                onCancel={onCancel}
                onConfirm={() => onConfirm(purchase)}
                onCharge={() => setView("charge")}
              />
            ) : (
              <ChargeView
                balance={state.balance.points}
                missing={missing}
                onCharge={(points) => {
                  dispatch({ type: "charge", points });
                  if (purchase) setView("confirm");
                  else onCancel();
                }}
                backLabel={purchase ? "구매로 돌아가기" : "닫기"}
                onBack={() => (purchase ? setView("confirm") : onCancel())}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

// r4-2의 구매 막대처럼 왼쪽에 무엇을 사는지 견본, 오른쪽에 이름을 두고, 그 아래 비용을 가장 크게 둔다.
// 잔액은 지금과 산 뒤를 영수증처럼 맞춰 적어, 모자라면 얼마가 모자란지 같은 줄에서 읽힌다.
function ConfirmView({
  purchase,
  cost,
  balance,
  missing,
  onCancel,
  onConfirm,
  onCharge,
}: {
  purchase: Purchase;
  cost: Cost;
  balance: number;
  missing: number;
  onCancel: () => void;
  onConfirm: () => void;
  onCharge: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const short = missing > 0;

  // 살 수 있으면 구매에, 모자라면 취소에 초점을 둔다.
  useEffect(() => {
    (short ? cancelRef : confirmRef).current?.focus();
  }, [short]);

  return (
    <div className="p-6">
      <div className="flex items-center gap-4">
        <PurchaseThumb purchase={purchase} />
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-muted">구매 확인</p>
          <h2 id="confirm-title" className="mt-1 font-title text-[22px] leading-tight">
            {purchaseName(purchase)}
          </h2>
          <p className="mt-1 text-[14px] text-muted">{purchaseDetail(purchase)}</p>
        </div>
      </div>

      <div className="mt-6 rounded-work bg-sunken px-5 py-4">
        <div className="flex items-end justify-between gap-4">
          <span className="pb-1.5 text-[14px] font-bold text-muted">비용</span>
          <Price
            currency={cost.currency}
            amount={cost.amount}
            className={`text-[36px] leading-none [&_svg]:size-6 ${short ? "text-warn" : ""}`}
          />
        </div>
        <dl className="mt-4 flex flex-col gap-1.5 border-t border-line pt-3 text-[14px]">
          <div className="flex justify-between">
            <dt className="text-muted">현재 잔액</dt>
            <dd>
              <Price currency={cost.currency} amount={balance} />
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">{short ? "부족" : "구매 후 잔액"}</dt>
            <dd>
              {short ? (
                <span className="font-extrabold text-warn tabular">
                  {currencyName[cost.currency]} {numberFormat.format(missing)}
                </span>
              ) : (
                <Price currency={cost.currency} amount={balance - cost.amount} />
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Button ref={cancelRef} onClick={onCancel}>
          취소
        </Button>
        <Button ref={confirmRef} variant="primary" disabled={short} onClick={onConfirm}>
          구매
        </Button>
      </div>

      {/* 충전은 r4의 맨 아래 충전 연결처럼 동그라미 + 와 함께 둔다. 포인트가 모자라면 글자를 본문색으로 올린다. */}
      {cost.currency === "points" ? (
        <button
          type="button"
          onClick={onCharge}
          className={`mx-auto mt-4 flex items-center gap-2 text-[14px] font-bold ${short ? "text-ink" : "text-muted hover:text-ink"}`}
        >
          <PlusCircle />
          포인트 충전
        </button>
      ) : (
        short && <p className="mt-4 text-center text-[13px] text-muted">코인은 경기 보상으로만 받습니다.</p>
      )}
    </div>
  );
}

// 무엇을 사는지 보여 주는 88px 견본. 상품은 카드처럼 등급 바탕에, 묶음과 팩은 무채색 바탕에 둔다.
// 그림은 아래 가장자리에서 조금 잘리게 키워 작은 칸 가운데 뜨지 않게 한다. 걸개는 문구가 끊기지 않게 칸 안에 둔다.
function PurchaseThumb({ purchase }: { purchase: Purchase }) {
  const box = "relative size-[88px] shrink-0 overflow-hidden rounded-work";
  if (purchase.kind === "pack") {
    return (
      <div className={`${box} grid place-items-center bg-sunken`}>
        <PackSleeve pack={getPack(purchase.packId)} className="h-[76px] w-[54px]" />
      </div>
    );
  }
  if (purchase.kind === "bundle") {
    const [home, away] = featuredBundle.itemIds.map(getItem);
    return (
      <div className={`${box} bg-sunken`}>
        <ItemArt art={away.art} className="absolute top-[10%] left-[34%] w-[80%] rotate-12" />
        <ItemArt art={home.art} className="absolute top-[14%] left-[-10%] w-[86%]" />
      </div>
    );
  }
  const item = getItem(purchase.itemId);
  const place = item.art.kind === "banner" ? "top-[24%] left-[-4%] w-[108%]" : "top-[12%] left-[5%] w-[90%]";
  return (
    <div className={box} style={{ background: rarityStyle[item.rarity].ground }}>
      <ItemArt art={item.art} className={`absolute ${place}`} />
    </div>
  );
}

function purchaseDetail(purchase: Purchase): string {
  switch (purchase.kind) {
    case "item":
      return `${rarityStyle[getItem(purchase.itemId).rarity].name} 등급`;
    case "bundle":
      return `${featuredBundle.itemIds.length}개 묶음`;
    case "pack": {
      const pack = getPack(purchase.packId);
      return `선수 ${pack.count}명, 레어 ${pack.rares}명`;
    }
  }
}

// r8처럼 충전 묶음을 세로 카드로 나란히 두고, 양이 많을수록 그림의 포인트 더미가 커진다.
// 보너스는 카드 아래 배지로, 실제 받는 양과 가격은 그 아래에 둔다.
function ChargeView({
  balance,
  missing,
  onCharge,
  backLabel,
  onBack,
}: {
  balance: number;
  missing: number;
  onCharge: (points: number) => void;
  backLabel: string;
  onBack: () => void;
}) {
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => firstRef.current?.focus(), []);
  return (
    <div>
      <div className="flex items-start justify-between gap-4 px-6 pt-6">
        <div>
          <h2 id="confirm-title" className="font-title text-[22px] leading-tight">
            포인트 충전
          </h2>
          {missing > 0 && (
            <p className="mt-1 text-[14px] font-bold text-warn">포인트 {numberFormat.format(missing)} 부족</p>
          )}
        </div>
        <Price currency="points" amount={balance} className="text-[17px]" />
      </div>
      <ul className="grid grid-cols-2 gap-2 px-6 pt-5 sm:grid-cols-4">
        {pointOffers.map((offer, index) => (
          <li key={offer.id}>
            <button
              ref={index === 0 ? firstRef : undefined}
              type="button"
              onClick={() => onCharge(offer.points)}
              aria-label={`포인트 ${numberFormat.format(offer.points)}, ${numberFormat.format(offer.won)}원`}
              className="group flex w-full flex-col overflow-hidden rounded-work border border-line bg-sunken text-center transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-muted"
            >
              <span className="relative grid h-[92px] place-items-center bg-[radial-gradient(70%_80%_at_50%_70%,#2a2d34,#15161a)]">
                <PointPile size={index} />
              </span>
              <span className="flex flex-1 flex-col items-center gap-1 px-2 pt-2.5 pb-3">
                <span className={`h-5 ${offer.bonusRate > 0 ? "" : "invisible"}`}>
                  <span className="rounded-work bg-ink px-1.5 py-0.5 text-[11px] font-extrabold text-surface">
                    보너스 {Math.round(offer.bonusRate * 100)}%
                  </span>
                </span>
                <Price currency="points" amount={offer.points} className="text-[18px]" />
                <span className="text-[13px] text-muted tabular">{numberFormat.format(offer.won)}원</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {/* r8처럼 아래 띠 가운데에 나가는 버튼 하나를 둔다. */}
      <div className="mt-6 flex justify-center border-t border-line bg-sunken px-6 py-4">
        <Button className="min-w-[180px]" onClick={onBack}>
          {backLabel}
        </Button>
      </div>
    </div>
  );
}

// 충전 묶음 그림: 묶음이 클수록 포인트 아이콘이 더 많이, 더 크게 쌓인다(r8의 동전 더미가 커지는 것과 같은 뜻).
const pileLayouts: { x: number; y: number; size: number }[][] = [
  [{ x: 0, y: 0, size: 30 }],
  [
    { x: -12, y: 4, size: 26 },
    { x: 12, y: -2, size: 32 },
  ],
  [
    { x: -20, y: 8, size: 26 },
    { x: 20, y: 6, size: 28 },
    { x: 0, y: -6, size: 36 },
  ],
  [
    { x: -28, y: 12, size: 24 },
    { x: 28, y: 10, size: 26 },
    { x: -12, y: -2, size: 32 },
    { x: 14, y: -6, size: 34 },
    { x: 0, y: 14, size: 28 },
  ],
];

function PointPile({ size }: { size: number }) {
  const layout = pileLayouts[Math.min(size, pileLayouts.length - 1)];
  return (
    <span className="relative block size-0 scale-[1.3]" aria-hidden="true">
      {layout.map((piece, index) => (
        <span
          key={index}
          className="absolute"
          style={{ left: piece.x - piece.size / 2, top: piece.y - piece.size / 2, width: piece.size, height: piece.size }}
        >
          <CurrencyIcon currency="points" className="size-full drop-shadow-[0_4px_6px_rgb(0_0_0/0.45)]" />
        </span>
      ))}
    </span>
  );
}

function PlusCircle() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 4.5 V11.5 M4.5 8 H11.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

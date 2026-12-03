import { Subscribe } from "../ui";

// 머리줄 '구독'으로 오는 화면. r3 홈처럼 구독 상자를 가운데에 둔다.
export function SubscribePage() {
  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-14 pb-24 sm:px-8 sm:pt-24">
      <Subscribe id="page-subscribe" />
    </div>
  );
}

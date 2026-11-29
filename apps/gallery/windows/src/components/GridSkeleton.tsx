// 처음 폴더를 읽는 동안 격자 자리에 세로 벽돌 모양의 회색 칸을 그린다(tastepin 로딩 표시: 스켈레톤, 빛이 지나감).
// 칸마다 높이를 열 폭의 몇 배로 정해 두어 실제 격자와 비슷한 들쭉날쭉함을 만든다.
const ratios = [1.5, 0.67, 1, 1.33, 0.75, 1.5, 1, 0.67, 1.33, 1, 0.75, 1.5, 0.67, 1, 1.33, 0.75, 1, 1.5, 0.67, 1.33, 1, 0.75, 1.5, 1];

export function GridSkeleton({ columnWidth }: { columnWidth: number }) {
  return (
    <div
      className="h-full overflow-hidden px-3 pt-12 sm:px-5"
      style={{ columnWidth, columnGap: 6 }}
      aria-busy="true"
      aria-label="폴더를 읽는 중"
    >
      {ratios.map((ratio, index) => (
        <span
          key={index}
          className="skeleton mb-1.5 block break-inside-avoid rounded-[3px]"
          style={{ aspectRatio: `1 / ${ratio}` }}
        />
      ))}
    </div>
  );
}

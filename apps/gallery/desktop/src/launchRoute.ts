// Lastframe에 지금 화면이 다음 실행의 첫 화면인지 알린다. 첫 화면일 때만 "/"를 답해 저장하게 하고, 아니면 null을 답해
// 저장하지도 보여 주지도 않게 한다(Lastframe README "Screens the URL does not name").
// 앱은 늘 "모든 항목"의 맨 위에서 시작하므로, 다시 켤 때 초기화되는 화면 상태가 모두 기본값이어야 첫 화면이다.
// 다시 켜도 남는 것(정렬, 항목의 즐겨찾기와 태그 같은 정보, 보관함 폴더)은 보지 않는다.
// Lastframe은 이 함수를 visibilitychange 같은 사건 안에서 동기로 부르므로, 마지막으로 그려진 화면의 값을 ref로 읽기만 한다.
import { useLayoutEffect, useRef } from "react";

import { emptyFilters, type Filters, type Place } from "./library";

export const defaultColumnWidth = 150;

// App이 가진 화면 상태 중 다시 켜면 초기화되고 저장 화면에 드러나는 것
export interface ScreenState {
  place: Place;
  filters: Filters;
  columnWidth: number;
  selected: string[];
  focusId: string | null;
  viewerId: string | null;
  sidebarOpen: boolean;
  infoOpen: boolean;
}

// 격자(Grid)가 마지막으로 그린 범위. 스크롤 위치 자체가 아니라 그 결과로 화면에 남는 것을 본다.
export interface GridStart {
  // 가상화 격자가 그리는 범위(위아래 overscan 포함)에 첫 묶음의 맨 위 줄 칸이 모두 들어 있다
  firstRowRendered: boolean;
  // "맨 위로" 단추가 떠 있다
  topButtonShown: boolean;
  // 연도 막대가 맨 위 연도를 가리킨다(막대가 없으면 true)
  firstYearCurrent: boolean;
}

function filtersAtDefault(filters: Filters): boolean {
  return (
    filters.kind === emptyFilters.kind &&
    filters.color === emptyFilters.color &&
    filters.tags.length === 0 &&
    filters.minRating === emptyFilters.minRating &&
    filters.query === emptyFilters.query
  );
}

function isLaunchScreen(screen: ScreenState, grid: GridStart, infoOpenAtLaunch: () => boolean): boolean {
  if (screen.place.type !== "all" || !filtersAtDefault(screen.filters) || screen.columnWidth !== defaultColumnWidth) return false;
  if (screen.selected.length > 0 || screen.focusId !== null || screen.viewerId !== null) return false;
  if (screen.sidebarOpen || screen.infoOpen !== infoOpenAtLaunch()) return false;
  if (!grid.firstRowRendered || grid.topButtonShown || !grid.firstYearCurrent) return false;
  // 컴포넌트 안에만 있는 상태는 그려진 화면에서 읽는다. 거르기 창(Popover)은 열려 있으면 단추가 aria-expanded="true"이고,
  // 보관함에서 빼기는 한 번 누르면 3초 동안 "정말 빼기" 단추로 바뀐다.
  const root = document.getElementById("root");
  return !root?.querySelector('[aria-expanded="true"], [aria-label$=" 정말 빼기"]');
}

// App에서 한 번 부른다. 반환한 ref는 "모든 항목" 탭의 Grid가 채운다.
export function useLaunchRoute(screen: ScreenState, infoOpenAtLaunch: () => boolean) {
  const latest = useRef(screen);
  const gridStart = useRef<GridStart>({ firstRowRendered: true, topButtonShown: false, firstYearCurrent: true });
  useLayoutEffect(() => {
    latest.current = screen;
  });
  useLayoutEffect(() => {
    window.__LASTFRAME_ROUTE__ = () => (isLaunchScreen(latest.current, gridStart.current, infoOpenAtLaunch) ? "/" : null);
    return () => {
      delete window.__LASTFRAME_ROUTE__;
    };
  }, [infoOpenAtLaunch]);
  return gridStart;
}

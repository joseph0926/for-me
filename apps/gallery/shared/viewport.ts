// 가장 짧은 열의 아래에 차례로 놓으므로 칸의 시작 위치는 감소하지 않는다.
// 긴 칸이 화면 위에서 시작해 안으로 걸쳐 들어올 수 있어 최대 높이만큼 더 찾는다.
export function visibleCells<T extends { y: number; height: number }>(
  cells: T[], maxHeight: number, from: number, to: number,
) {
  let lo = 0;
  let hi = cells.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cells[mid].y < from - maxHeight) lo = mid + 1;
    else hi = mid;
  }
  const result: T[] = [];
  for (let i = lo; i < cells.length && cells[i].y <= to; i++) {
    if (cells[i].y + cells[i].height >= from) result.push(cells[i]);
  }
  return result;
}

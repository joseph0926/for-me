// 세로 벽돌 격자(tastepin 사진 갤러리 격자): 열 폭을 같게 하고, 항목을 원본 비율대로 가장 짧은 열 아래에 쌓는다.
export interface Sized {
  id: string;
  width: number;
  height: number;
}

export interface Placed<T> {
  item: T;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Masonry<T> {
  cells: Placed<T>[];
  height: number;
}

// columnWidth는 바라는 열 폭이다. 너비를 꽉 채우도록 열 수를 정한 뒤 실제 폭을 조금 늘린다.
export function masonry<T extends Sized>(items: T[], containerWidth: number, columnWidth: number, gap: number): Masonry<T> {
  if (containerWidth <= 0 || items.length === 0) return { cells: [], height: 0 };
  const columns = Math.max(2, Math.floor((containerWidth + gap) / (columnWidth + gap)));
  const width = (containerWidth - gap * (columns - 1)) / columns;
  const bottoms: number[] = Array(columns).fill(0);
  const cells = items.map((item) => {
    const column = bottoms.indexOf(Math.min(...bottoms));
    // 아주 긴 세로 이미지가 한 열을 독차지하지 않게 폭의 2.5배에서 자른다(칸은 object-cover로 채운다).
    const height = width * Math.min(item.width > 0 && item.height > 0 ? item.height / item.width : 9 / 16, 2.5);
    const cell = { item, x: column * (width + gap), y: bottoms[column], width, height };
    bottoms[column] += height + gap;
    return cell;
  });
  return { cells, height: Math.max(...bottoms) - gap };
}

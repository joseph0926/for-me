package dev.forme.gallery.library

/**
 * 사진 보기에서 좌우로 넘길 순서. 보관함에 보이는 칸의 순서와 같게 둔다.
 * 일 단위에서는 크게 둔 칸이 그날 맨 앞이므로 시간 순서와 조금 다르다. 월과 연 단위에는 칸이 없다.
 */
fun viewerOrder(rows: List<LibraryRow>): List<MediaItem> = rows.mapNotNull { row ->
    when (row) {
        is LibraryRow.DayHero -> row.item
        is LibraryRow.Tile -> row.item
        is LibraryRow.Card -> null
    }
}

/**
 * 목록이 바뀐 뒤(다른 앱이 사진을 지우거나 찍은 뒤) 사진 보기에서 보여 줄 자리.
 * 보던 항목이 남아 있으면 그 자리, 사라졌으면 같은 자리에 온 다음 항목, 끝이었으면 마지막 항목이다.
 * 목록이 비면 null이고 사진 보기를 닫는다.
 */
fun viewerIndexAfterChange(items: List<MediaItem>, shownId: Long, previousIndex: Int): Int? {
    if (items.isEmpty()) return null
    val index = items.indexOfFirst { it.id == shownId }
    return if (index >= 0) index else previousIndex.coerceIn(0, items.lastIndex)
}

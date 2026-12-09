package dev.forme.gallery.library

import java.text.Collator
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

enum class SortKey(val label: String) {
    MODIFIED("수정 시간"), ADDED("기기에 추가된 시간"), NAME("이름순");

    fun directionLabel(reversed: Boolean): String = when (this) {
        NAME -> if (reversed) "역순" else "가나다순"
        else -> if (reversed) "오래된순" else "최신순"
    }
}

data class GallerySort(val key: SortKey = SortKey.MODIFIED, val reversedKeys: Set<SortKey> = emptySet()) {
    val reversed get() = key in reversedKeys

    fun withDirection(reverse: Boolean) = copy(reversedKeys = if (reverse) reversedKeys + key else reversedKeys - key)

    fun date(item: MediaItem, zone: ZoneId): LocalDate? {
        val seconds = when (key) {
            SortKey.MODIFIED -> item.modifiedSeconds
            SortKey.ADDED -> item.addedSeconds
            SortKey.NAME -> return null
        }
        return seconds.takeIf { it > 0 }?.let { Instant.ofEpochSecond(it).atZone(zone).toLocalDate() }
    }

    fun comparator(): Comparator<MediaItem> {
        val collator = Collator.getInstance(Locale.KOREAN)
        fun names(a: MediaItem, b: MediaItem) = compareNatural(a.displayName, b.displayName, collator)
        val modified = Comparator<MediaItem> { a, b -> compareTime(a.modifiedSeconds, b.modifiedSeconds, key == SortKey.MODIFIED && reversed) }
        val added = Comparator<MediaItem> { a, b -> compareTime(a.addedSeconds, b.addedSeconds, key == SortKey.ADDED && reversed) }
        val name = Comparator<MediaItem> { a, b -> if (key == SortKey.NAME && reversed) names(b, a) else names(a, b) }
        val order = when (key) {
            SortKey.MODIFIED -> modified.then(added).then(name)
            SortKey.ADDED -> added.then(modified).then(name)
            SortKey.NAME -> name.then(modified).then(added)
        }
        return order.thenComparator { a, b -> compareNatural(a.relativePath, b.relativePath, collator) }
            .thenBy { it.relativePath }.thenBy { it.displayName }.thenByDescending { it.id }
    }
}

private fun compareTime(a: Long, b: Long, reversed: Boolean): Int {
    if (a <= 0 || b <= 0) return (a <= 0).compareTo(b <= 0)
    return if (reversed) a.compareTo(b) else b.compareTo(a)
}

// 숫자 덩어리는 정수로 바꾸지 않고 자릿수부터 비교해 긴 파일 번호도 다룬다.
private val nameParts = Regex("[0-9]+|[^0-9]+")
private fun compareNatural(a: String, b: String, collator: Collator): Int {
    if (a == b) return 0
    val left = nameParts.findAll(a).iterator()
    val right = nameParts.findAll(b).iterator()
    while (left.hasNext() && right.hasNext()) {
        val x = left.next().value
        val y = right.next().value
        val numericX = x.first() in '0'..'9'
        val numericY = y.first() in '0'..'9'
        val result = when {
            numericX && numericY -> {
                val m = x.trimStart('0')
                val n = y.trimStart('0')
                if (m.length != n.length) m.length.compareTo(n.length) else m.compareTo(n)
            }
            numericX != numericY -> if (numericX) -1 else 1
            else -> collator.compare(x, y)
        }
        if (result != 0) return result
    }
    return left.hasNext().compareTo(right.hasNext())
}

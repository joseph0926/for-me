package dev.forme.gallery.library

import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Test

class GallerySortTest {
    private val sample = MediaItem(1, MediaKind.PHOTO, 1000, 600, 0, false, displayName = "사진2", addedSeconds = 400)
    private val items = listOf(
        sample.copy(id = 5, modifiedSeconds = 0, addedSeconds = 900),
        sample.copy(id = 4, displayName = "사진10"),
        sample.copy(id = 3, relativePath = "여행/"),
        sample.copy(id = 2, relativePath = "가족/"),
        sample.copy(id = 1, modifiedSeconds = 100, addedSeconds = 0),
    )

    @Test
    fun `세 기준과 양방향에서 시간 누락 숫자 이름 경로를 차례로 비교한다`() {
        fun check(key: SortKey, reversed: Boolean, expected: List<Long>) {
            val library = Library(items, ZoneOffset.UTC, GallerySort(key).withDirection(reversed))
            assertEquals(expected, library.items.map { it.id })
        }
        check(SortKey.MODIFIED, false, listOf(2, 3, 4, 1, 5))
        check(SortKey.MODIFIED, true, listOf(1, 2, 3, 4, 5))
        check(SortKey.ADDED, false, listOf(5, 2, 3, 4, 1))
        check(SortKey.ADDED, true, listOf(2, 3, 4, 5, 1))
        check(SortKey.NAME, false, listOf(2, 3, 1, 5, 4))
        check(SortKey.NAME, true, listOf(4, 2, 3, 1, 5))
    }

    @Test
    fun `날짜 묶음은 선택한 시간을 따르고 이름순에는 없다`() {
        val photo = sample.copy(modifiedSeconds = 86400, addedSeconds = 3 * 86400)
        val photos = listOf(photo, sample.copy(id = 2, modifiedSeconds = 0, addedSeconds = 0))
        fun days(key: SortKey) = Library(photos, ZoneOffset.UTC, GallerySort(key)).days.map { it.key }
        assertEquals(listOf("1970-01-02", UNKNOWN_TIME), days(SortKey.MODIFIED))
        assertEquals(listOf("1970-01-04", UNKNOWN_TIME), days(SortKey.ADDED))
        assertEquals(emptyList<String>(), days(SortKey.NAME))
    }
}

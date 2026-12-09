package dev.forme.gallery.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId

class SearchTest {
    private val seoul = ZoneId.of("Asia/Seoul")

    private fun item(id: Long, taken: String, name: String) = MediaItem(
        id = id,
        kind = MediaKind.PHOTO,
        takenAtMillis = LocalDateTime.parse(taken).atZone(seoul).toInstant().toEpochMilli(),
        modifiedSeconds = LocalDateTime.parse(taken).atZone(seoul).toEpochSecond(),
        durationMillis = 0,
        favorite = false,
        displayName = name,
    )

    @Test
    fun `보관함의 날짜 표기와 숫자 표기를 날짜로 읽는다`() {
        assertEquals(DateTerm.Day(LocalDate.of(2025, 12, 24)), parseDateTerm("2025년 12월 24일"))
        assertEquals(DateTerm.Day(LocalDate.of(2025, 12, 24)), parseDateTerm(" 2025-12-24 "))
        assertEquals(DateTerm.Day(LocalDate.of(2025, 12, 24)), parseDateTerm("2025/12/24"))
        assertEquals(DateTerm.Month(YearMonth.of(2025, 12)), parseDateTerm("2025년 12월"))
        assertEquals(DateTerm.Month(YearMonth.of(2025, 12)), parseDateTerm("2025.12"))
        assertEquals(DateTerm.Year(2026), parseDateTerm("2026년"))
        assertEquals(DateTerm.MonthDayOfAnyYear(11, 22), parseDateTerm("11월 22일"))
        assertEquals(DateTerm.MonthDayOfAnyYear(2, 29), parseDateTerm("2월 29일"))
        assertEquals(DateTerm.MonthOfAnyYear(11), parseDateTerm("11월"))
    }

    @Test
    fun `없는 날짜와 날짜가 아닌 말은 날짜로 읽지 않는다`() {
        assertNull(parseDateTerm("13월"))
        assertNull(parseDateTerm("2월 30일"))
        assertNull(parseDateTerm("2025-02-30"))
        assertNull(parseDateTerm("바다"))
        assertNull(parseDateTerm("IMG_2025"))
    }

    private val library = Library(
        listOf(
            item(1, "2026-11-22T15:00", "IMG_1122.jpg"),
            item(2, "2026-11-28T09:00", "Screenshot_1122.png"),
            item(3, "2026-11-27T10:00", "beach.JPG"),
            item(4, "2025-11-22T12:00", "old.jpg"),
        ),
        seoul,
    )

    @Test
    fun `날짜가 맞는 사진이 앨범 이름이 맞는 사진보다, 그 사진이 파일 이름만 맞는 사진보다 앞에 온다`() {
        // "11월 22일"은 해와 관계없이 1과 4의 날짜가 맞는다. 2와 3은 이름이 "11월 22일"인 앨범에 들어 있다.
        val names = mapOf(2L to listOf("11월 22일 모음"), 3L to listOf("11월 22일 모음"))
        val result = search("11월 22일", library, names)
        assertEquals(listOf(1L, 4L, 2L, 3L), result.best.map { it.id })
    }

    @Test
    fun `파일 이름만 맞는 사진은 날짜나 앨범 이름이 맞는 사진보다 뒤에 온다`() {
        val withNames = Library(
            listOf(
                item(5, "2026-11-28T09:00", "2025년 여행.jpg"),
                item(6, "2025-03-01T09:00", "a.jpg"),
                item(7, "2026-11-27T09:00", "b.jpg"),
            ),
            seoul,
        )
        // 5는 파일 이름만, 6은 날짜가, 7은 앨범 이름이 맞는다. 5가 가장 최근이어도 맨 뒤다.
        val result = search("2025년", withNames, mapOf(7L to listOf("2025년 여름")))
        assertEquals(listOf(6L, 7L, 5L), result.best.map { it.id })
    }

    @Test
    fun `파일 이름은 대소문자를 가리지 않고 찾는다`() {
        // beach.JPG도 "jpg"로 찾는다.
        assertEquals(listOf(3L, 1L, 4L), search("jpg", library, emptyMap()).best.map { it.id })
        assertEquals(listOf(3L), search("BEACH", library, emptyMap()).best.map { it.id })
    }

    @Test
    fun `같은 정도로 맞으면 최근 사진이 먼저다`() {
        assertEquals(listOf(2L, 1L), search("1122", library, emptyMap()).best.map { it.id })
    }

    @Test
    fun `날짜별 묶음은 최근 순이다`() {
        val result = search("11월", library, emptyMap())
        assertEquals(listOf("2026-11-28", "2026-11-27", "2026-11-22", "2025-11-22"), result.recentByDay.map { it.key })
    }

    @Test
    fun `빈 검색어와 맞는 것이 없는 검색어는 결과가 없다`() {
        assertEquals(0, search("  ", library, emptyMap()).count)
        assertEquals(0, search("고양이", library, emptyMap()).count)
    }
}

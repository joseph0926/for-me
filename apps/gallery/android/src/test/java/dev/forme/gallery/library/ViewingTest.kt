package dev.forme.gallery.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class ViewingTest {
    private val seoul = ZoneId.of("Asia/Seoul")

    private fun item(id: Long, taken: String, kind: MediaKind = MediaKind.PHOTO) = MediaItem(
        id = id,
        kind = kind,
        takenAtMillis = LocalDateTime.parse(taken).atZone(seoul).toInstant().toEpochMilli(),
        modifiedSeconds = LocalDateTime.parse(taken).atZone(seoul).toEpochSecond(),
        durationMillis = 0,
        favorite = false,
    )

    private val library = Library(
        listOf(
            item(1, "2026-11-22T15:41"),
            item(2, "2026-11-22T16:02", MediaKind.VIDEO),
            item(3, "2026-11-22T14:00"),
            item(4, "2026-10-03T12:00"),
        ),
        seoul,
    )

    @Test
    fun `일 단위에서 넘기는 순서는 시간순으로 놓은 격자 순서다`() {
        // 11월 22일의 첫 항목인 동영상(2)이 크게 보이고 사진(1)이 뒤따른다.
        assertEquals(listOf(2L, 1L, 3L, 4L), viewerOrder(libraryRows(library, LibraryUnit.DAY)).map { it.id })
    }

    @Test
    fun `전체 단위에서 넘기는 순서는 최근 순이다`() {
        assertEquals(listOf(2L, 1L, 3L, 4L), viewerOrder(libraryRows(library, LibraryUnit.ALL)).map { it.id })
    }

    @Test
    fun `월 단위에는 넘길 칸이 없다`() {
        assertEquals(emptyList<MediaItem>(), viewerOrder(libraryRows(library, LibraryUnit.MONTH)))
    }

    @Test
    fun `보던 항목이 남아 있으면 자리가 옮겨져도 그 항목을 보여 준다`() {
        val items = listOf(item(9, "2026-11-28T09:00"), item(1, "2026-11-22T15:41"), item(3, "2026-11-22T14:00"))
        assertEquals(1, viewerIndexAfterChange(items, shownId = 1, previousIndex = 0))
    }

    @Test
    fun `보던 항목이 사라지면 같은 자리에 온 다음 항목을 보여 준다`() {
        val items = listOf(item(1, "2026-11-22T15:41"), item(3, "2026-11-22T14:00"), item(4, "2026-10-03T12:00"))
        // 2를 보다가(자리 1) 2가 지워지면 자리 1에 온 3을 보여 준다.
        assertEquals(1, viewerIndexAfterChange(items, shownId = 2, previousIndex = 1))
    }

    @Test
    fun `마지막 항목이 사라지면 새 마지막 항목을 보여 준다`() {
        val items = listOf(item(1, "2026-11-22T15:41"), item(3, "2026-11-22T14:00"))
        assertEquals(1, viewerIndexAfterChange(items, shownId = 4, previousIndex = 2))
    }

    @Test
    fun `목록이 비면 사진 보기를 닫는다`() {
        assertNull(viewerIndexAfterChange(emptyList(), shownId = 1, previousIndex = 0))
    }
}

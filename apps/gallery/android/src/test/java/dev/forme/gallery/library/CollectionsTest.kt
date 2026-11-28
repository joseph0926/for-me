package dev.forme.gallery.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class CollectionsTest {
    private val seoul = ZoneId.of("Asia/Seoul")

    private fun item(id: Long, taken: String, bucket: Long = 1, bucketName: String = "Camera", name: String = "IMG_$id.jpg") = MediaItem(
        id = id,
        kind = MediaKind.PHOTO,
        takenAtMillis = LocalDateTime.parse(taken).atZone(seoul).toInstant().toEpochMilli(),
        modifiedSeconds = 0,
        durationMillis = 0,
        favorite = false,
        displayName = name,
        relativePath = "DCIM/$bucketName/",
        bucketId = bucket,
        bucketName = bucketName,
        sizeBytes = id * 1000,
    )

    @Test
    fun `기기 폴더는 가장 최근 사진이 있는 폴더가 먼저이고 폴더 안은 최근 순이다`() {
        val library = Library(
            listOf(
                item(1, "2026-11-20T10:00", bucket = 1, bucketName = "Camera"),
                item(2, "2026-11-28T10:00", bucket = 2, bucketName = "Screenshots"),
                item(3, "2026-11-25T10:00", bucket = 1, bucketName = "Camera"),
            ),
            seoul,
        )
        val folders = deviceFolders(library.items)
        assertEquals(listOf("Screenshots", "Camera"), folders.map { it.name })
        assertEquals(listOf(3L, 1L), folders[1].items.map { it.id })
    }

    @Test
    fun `이름이 없는 기기 폴더는 이름 없는 폴더로 보인다`() {
        val folders = deviceFolders(listOf(item(1, "2026-11-20T10:00", bucketName = "")))
        assertEquals("이름 없는 폴더", folders.single().name)
    }

    @Test
    fun `앨범 기록은 번호로 찾고 최근 순으로 보인다`() {
        val library = Library(listOf(item(1, "2026-11-20T10:00"), item(2, "2026-11-28T10:00")), seoul)
        val entries = library.items.reversed().map { it.toAlbumEntry() }
        val resolved = resolveAlbum(entries, library)
        assertEquals(listOf(2L, 1L), resolved.items.map { it.id })
        assertEquals(emptyList<Pair<Long, Long>>(), resolved.remapped)
    }

    @Test
    fun `번호가 바뀐 사진은 같은 파일로 다시 찾고 옛 번호에서 새 번호로 고칠 짝을 돌려준다`() {
        val before = item(1, "2026-11-20T10:00")
        // 미디어 정보가 다시 만들어져 같은 파일이 101번이 됐다.
        val library = Library(listOf(before.copy(id = 101)), seoul)
        val resolved = resolveAlbum(listOf(before.toAlbumEntry()), library)
        assertEquals(listOf(101L), resolved.items.map { it.id })
        assertEquals(listOf(1L to 101L), resolved.remapped)
    }

    @Test
    fun `크기가 다른 파일은 이름이 같아도 같은 사진으로 보지 않는다`() {
        val before = item(1, "2026-11-20T10:00")
        val library = Library(listOf(before.copy(id = 101, sizeBytes = 999)), seoul)
        val resolved = resolveAlbum(listOf(before.toAlbumEntry()), library)
        assertEquals(emptyList<MediaItem>(), resolved.items)
    }

    @Test
    fun `보관함에 없는 사진(휴지통, 지움)은 보이지 않지만 다른 사진은 보인다`() {
        val library = Library(listOf(item(2, "2026-11-28T10:00")), seoul)
        val gone = item(1, "2026-11-20T10:00").toAlbumEntry()
        val resolved = resolveAlbum(listOf(gone, library.items.single().toAlbumEntry()), library)
        assertEquals(listOf(2L), resolved.items.map { it.id })
    }

    @Test
    fun `요청 한 번에는 1개부터 2000개까지 넣을 수 있다`() {
        assertFalse(fitsOneRequest(0))
        assertTrue(fitsOneRequest(1))
        assertTrue(fitsOneRequest(MAX_ITEMS_PER_REQUEST))
        assertFalse(fitsOneRequest(MAX_ITEMS_PER_REQUEST + 1))
    }
}

package dev.forme.gallery.library

/** 기기 폴더 하나(카메라, 스크린샷 등). 항목은 최근 순이다. */
data class DeviceFolder(val id: Long, val name: String, val items: List<MediaItem>)

/**
 * 사진이 있는 기기 폴더. 가장 최근 사진이 있는 폴더가 먼저다.
 * [items]가 이미 최근 순이므로 폴더 안 순서도 그대로 최근 순이 된다.
 */
fun deviceFolders(items: List<MediaItem>): List<DeviceFolder> =
    items.groupBy { it.bucketId }
        .map { (id, folderItems) -> DeviceFolder(id, folderItems.first().bucketName.ifEmpty { "이름 없는 폴더" }, folderItems) }

/**
 * 앱 앨범에 넣은 사진 한 장의 기록. MediaStore 번호([mediaId])가 기기에서 다시 매겨지면(미디어 정보 초기화, 기기 옮기기)
 * 같은 사진을 폴더, 파일 이름, 크기, 촬영 시각으로 다시 찾는다.
 */
data class AlbumEntry(
    val mediaId: Long,
    val relativePath: String,
    val displayName: String,
    val sizeBytes: Long,
    val takenAtMillis: Long,
)

fun MediaItem.toAlbumEntry() = AlbumEntry(id, relativePath, displayName, sizeBytes, takenAtMillis)

/** 앱 앨범의 지금 항목과, 번호가 바뀌어 다시 찾은 기록(옛 번호에서 새 번호로). */
data class ResolvedAlbum(val items: List<MediaItem>, val remapped: List<Pair<Long, Long>>)

/**
 * 앨범 기록을 지금 보관함의 항목으로 바꾼다. 번호로 먼저 찾고, 없으면 같은 파일을 찾는다.
 * 어느 쪽으로도 없는 기록(휴지통에 있거나 지운 사진)은 보이지 않지만 기록은 남긴다. 휴지통에서 되돌리면 다시 보인다.
 * 항목은 최근 순이다.
 */
fun resolveAlbum(entries: List<AlbumEntry>, library: Library): ResolvedAlbum {
    val byId = library.items.associateBy { it.id }
    val bySameFile by lazy { library.items.associateBy { it.toAlbumEntry().copy(mediaId = 0) } }
    val remapped = mutableListOf<Pair<Long, Long>>()
    val found = LinkedHashMap<Long, MediaItem>()
    for (entry in entries) {
        val item = byId[entry.mediaId] ?: bySameFile[entry.copy(mediaId = 0)]?.also { remapped += entry.mediaId to it.id }
        if (item != null) found[item.id] = item
    }
    return ResolvedAlbum(found.values.sortedWith(library.order), remapped)
}

/**
 * 즐겨찾기, 휴지통, 되돌리기, 영구 삭제 요청 한 번에 넣을 수 있는 최대 항목 수.
 * 대상 SDK 36 이상에서 MediaStore가 이보다 많으면 요청을 거절한다(docs/research.md#삭제와-휴지통).
 */
const val MAX_ITEMS_PER_REQUEST = 2000

fun fitsOneRequest(count: Int): Boolean = count in 1..MAX_ITEMS_PER_REQUEST

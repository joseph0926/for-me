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
data class AlbumEntry(val mediaId: Long, val file: AlbumFile, val storeRowKey: String?)

data class AlbumFile(val relativePath: String, val displayName: String, val sizeBytes: Long, val takenAtMillis: Long)

fun MediaItem.toAlbumEntry() = AlbumEntry(id, AlbumFile(relativePath, displayName, sizeBytes, takenAtMillis), storeRowKey)

/** 지금 보이는 항목과 저장 정보를 갱신할 항목. 갱신은 옛 번호로 찾는다. */
data class ResolvedAlbum(val items: List<MediaItem>, val updates: Map<Long, AlbumEntry>)

fun resolveAlbum(entries: List<AlbumEntry>, library: Library): ResolvedAlbum {
    val byId = library.items.associateBy { it.id }
    val byFile by lazy { library.items.groupBy { it.toAlbumEntry().file } }
    val updates = mutableMapOf<Long, AlbumEntry>()
    val found = LinkedHashMap<Long, MediaItem>()
    for (entry in entries) {
        val sameId = byId[entry.mediaId]
        // 같은 색인의 같은 줄이면 이름 변경과 편집을 따라간다. 옛 앨범이나 재색인 후에는 파일 정보로 찾는다.
        val sameRow = sameId != null && entry.storeRowKey != null && entry.storeRowKey == sameId.storeRowKey
        val item = if (sameId != null && (sameRow || sameId.toAlbumEntry().file == entry.file)) {
            sameId
        } else {
            byFile[entry.file]?.singleOrNull() ?: continue
        }
        found[item.id] = item
        val current = item.toAlbumEntry()
        if (entry != current && (current.storeRowKey != null || current.mediaId != entry.mediaId)) {
            updates[entry.mediaId] = current
        }
    }
    return ResolvedAlbum(found.values.sortedWith(library.order), updates)
}

/**
 * 즐겨찾기, 휴지통, 되돌리기, 영구 삭제 요청 한 번에 넣을 수 있는 최대 항목 수.
 * 대상 SDK 36 이상에서 MediaStore가 이보다 많으면 요청을 거절한다(docs/research.md#삭제와-휴지통).
 */
const val MAX_ITEMS_PER_REQUEST = 2000

fun fitsOneRequest(count: Int): Boolean = count in 1..MAX_ITEMS_PER_REQUEST

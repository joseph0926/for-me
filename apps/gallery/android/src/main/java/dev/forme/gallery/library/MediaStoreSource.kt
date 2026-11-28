package dev.forme.gallery.library

import android.content.ContentResolver
import android.content.ContentUris
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns

/**
 * 기기의 사진과 동영상 목록을 MediaStore에서 읽는다. 앱이 읽을 수 있는 항목만 돌아오므로,
 * 부분 허용이면 사용자가 고른 항목만 나온다. 아직 쓰는 중인 항목은 빠진다.
 */
class MediaStoreSource(private val resolver: ContentResolver) {
    /** 휴지통에 없는 사진과 동영상 */
    fun loadAll(): List<MediaItem> = query(Bundle())

    /** 휴지통의 사진과 동영상. 최근에 옮긴 것이 먼저다(시스템이 정한 영구 삭제 시각이 늦은 순서). */
    fun loadTrashed(): List<MediaItem> = query(
        Bundle().apply {
            putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, MediaStore.MATCH_ONLY)
            putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, "${FileColumns.DATE_EXPIRES} DESC")
        },
    )

    private fun query(args: Bundle): List<MediaItem> {
        args.putString(ContentResolver.QUERY_ARG_SQL_SELECTION, "${FileColumns.MEDIA_TYPE} IN (?, ?)")
        args.putStringArray(
            ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS,
            arrayOf(FileColumns.MEDIA_TYPE_IMAGE.toString(), FileColumns.MEDIA_TYPE_VIDEO.toString()),
        )
        val cursor = try {
            resolver.query(filesCollection, projection, args, null)
        } catch (e: SecurityException) {
            // 권한이 읽기 직전에 회수된 경우다. 화면은 다시 보일 때 권한을 새로 확인한다.
            null
        } ?: return emptyList()
        return cursor.use { c -> Columns(c).let { columns -> buildList(c.count) { while (c.moveToNext()) add(columns.read(c)) } } }
    }

    private class Columns(c: Cursor) {
        private val id = c.getColumnIndexOrThrow(FileColumns._ID)
        private val type = c.getColumnIndexOrThrow(FileColumns.MEDIA_TYPE)
        private val taken = c.getColumnIndexOrThrow(FileColumns.DATE_TAKEN)
        private val modified = c.getColumnIndexOrThrow(FileColumns.DATE_MODIFIED)
        private val duration = c.getColumnIndexOrThrow(FileColumns.DURATION)
        private val favorite = c.getColumnIndexOrThrow(FileColumns.IS_FAVORITE)
        private val width = c.getColumnIndexOrThrow(FileColumns.WIDTH)
        private val height = c.getColumnIndexOrThrow(FileColumns.HEIGHT)
        private val orientation = c.getColumnIndexOrThrow(FileColumns.ORIENTATION)
        private val name = c.getColumnIndexOrThrow(FileColumns.DISPLAY_NAME)
        private val path = c.getColumnIndexOrThrow(FileColumns.RELATIVE_PATH)
        private val bucketId = c.getColumnIndexOrThrow(FileColumns.BUCKET_ID)
        private val bucketName = c.getColumnIndexOrThrow(FileColumns.BUCKET_DISPLAY_NAME)
        private val size = c.getColumnIndexOrThrow(FileColumns.SIZE)
        private val mime = c.getColumnIndexOrThrow(FileColumns.MIME_TYPE)

        fun read(c: Cursor): MediaItem {
            val modifiedSeconds = c.getLong(modified)
            // 미디어 정보의 가로와 세로는 저장된 방향이다. 90도나 270도로 돌려 보이는 사진은 둘을 바꾼다.
            val turned = !c.isNull(orientation) && c.getInt(orientation) % 180 != 0
            val storedWidth = c.intOrZero(width)
            val storedHeight = c.intOrZero(height)
            return MediaItem(
                id = c.getLong(id),
                kind = if (c.getInt(type) == FileColumns.MEDIA_TYPE_VIDEO) MediaKind.VIDEO else MediaKind.PHOTO,
                // 촬영 정보가 없는 파일(받은 이미지, 화면 캡처 일부)은 파일을 마지막으로 고친 시각으로 둔다.
                takenAtMillis = if (c.isNull(taken)) modifiedSeconds * 1000 else c.getLong(taken),
                modifiedSeconds = modifiedSeconds,
                durationMillis = if (c.isNull(duration)) 0 else c.getLong(duration),
                favorite = c.getInt(favorite) == 1,
                width = if (turned) storedHeight else storedWidth,
                height = if (turned) storedWidth else storedHeight,
                displayName = c.getString(name).orEmpty(),
                relativePath = c.getString(path).orEmpty(),
                bucketId = if (c.isNull(bucketId)) 0 else c.getLong(bucketId),
                bucketName = c.getString(bucketName).orEmpty(),
                sizeBytes = if (c.isNull(size)) 0 else c.getLong(size),
                mimeType = c.getString(mime).orEmpty(),
            )
        }

        private fun Cursor.intOrZero(index: Int) = if (isNull(index)) 0 else getInt(index)
    }

    companion object {
        /** 사진과 동영상이 함께 있는 표. 바뀌었는지 지켜볼 때도 이 주소를 쓴다. */
        val filesCollection: Uri = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL)

        private val projection = arrayOf(
            FileColumns._ID,
            FileColumns.MEDIA_TYPE,
            FileColumns.DATE_TAKEN,
            FileColumns.DATE_MODIFIED,
            FileColumns.DURATION,
            FileColumns.IS_FAVORITE,
            FileColumns.WIDTH,
            FileColumns.HEIGHT,
            FileColumns.ORIENTATION,
            FileColumns.DISPLAY_NAME,
            FileColumns.RELATIVE_PATH,
            FileColumns.BUCKET_ID,
            FileColumns.BUCKET_DISPLAY_NAME,
            FileColumns.SIZE,
            FileColumns.MIME_TYPE,
        )
    }
}

/** 썸네일, 사진 보기, 즐겨찾기와 휴지통 요청에 쓰는 항목 주소. 요청 함수는 Images나 Video 표의 주소를 받는다. */
fun MediaItem.contentUri(): Uri {
    val collection = when (kind) {
        MediaKind.PHOTO -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
        MediaKind.VIDEO -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
    }
    return ContentUris.withAppendedId(collection, id)
}

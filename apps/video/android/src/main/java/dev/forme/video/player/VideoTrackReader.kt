package dev.forme.video.player

import android.content.ContentResolver
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.io.IOException

/** 첫 영상 트랙을 골라 [read]에 넘긴다. Android가 파일이나 트랙을 읽지 못하면 null이다. */
internal fun <T> readVideoTrack(resolver: ContentResolver, uri: Uri, read: (MediaExtractor, MediaFormat) -> T): T? {
    val extractor = MediaExtractor()
    return try {
        // 재생 중인 파일의 읽기 위치를 건드리지 않도록 같은 파일을 따로 연다.
        resolver.openFileDescriptor(uri, "r")?.use { fd ->
            extractor.setDataSource(fd.fileDescriptor)
        } ?: return null
        val track = (0 until extractor.trackCount).firstOrNull {
            extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true
        } ?: return null
        extractor.selectTrack(track)
        read(extractor, extractor.getTrackFormat(track))
    } catch (_: IOException) {
        null
    } catch (_: RuntimeException) {
        null
    } finally {
        extractor.release()
    }
}

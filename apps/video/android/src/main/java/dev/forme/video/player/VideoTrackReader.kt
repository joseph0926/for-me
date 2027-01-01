package dev.forme.video.player

import android.content.ContentResolver
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.io.IOException

internal fun MediaExtractor.trackMime(track: Int): String =
    getTrackFormat(track).getString(MediaFormat.KEY_MIME).orEmpty()

internal fun MediaExtractor.firstVideoTrack(): Int? =
    (0 until trackCount).firstOrNull { trackMime(it).startsWith("video/") }

/** 첫 영상 트랙을 고른 채로 연다. Android가 파일이나 트랙을 읽지 못하면 null이다. 연 쪽이 release를 부른다. */
internal fun openVideoTrack(resolver: ContentResolver, uri: Uri): MediaExtractor? {
    val extractor = MediaExtractor()
    var opened = false
    return try {
        // 재생 중인 파일의 읽기 위치를 건드리지 않도록 같은 파일을 따로 연다.
        resolver.openFileDescriptor(uri, "r")?.use { fd ->
            extractor.setDataSource(fd.fileDescriptor)
        } ?: return null
        extractor.selectTrack(extractor.firstVideoTrack() ?: return null)
        opened = true
        extractor
    } catch (_: IOException) {
        null
    } catch (_: RuntimeException) {
        null
    } finally {
        if (!opened) extractor.release()
    }
}

/** 첫 영상 트랙의 형식을 [read]에 넘긴다. 파일, 트랙이나 형식을 읽지 못하면 null이다. */
internal fun <T> readVideoFormat(resolver: ContentResolver, uri: Uri, read: (MediaFormat) -> T): T? {
    val extractor = openVideoTrack(resolver, uri) ?: return null
    return try {
        read(extractor.getTrackFormat(extractor.sampleTrackIndex))
    } catch (_: RuntimeException) {
        null
    } finally {
        extractor.release()
    }
}

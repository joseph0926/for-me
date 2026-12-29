@file:OptIn(UnstableApi::class)

package dev.forme.music.data

import android.content.ContentResolver
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.annotation.OptIn
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.extractor.MpegAudioUtil
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel

/** 크기와 헤더를 같은 파일에서 읽는다. 권한이 없거나 크기가 불명확하면 경고하지 않는다. */
internal fun ContentResolver.mayBeTruncated(uri: Uri): Boolean {
    return try {
        val file = openFileDescriptor(uri, "r") ?: return false
        ParcelFileDescriptor.AutoCloseInputStream(file).use { input ->
            isShortMp3(input.channel)
        }
    } catch (_: IOException) {
        false
    } catch (_: SecurityException) {
        false
    } catch (_: IllegalArgumentException) {
        false
    }
}

// Xing과 Info의 크기는 앞에 붙은 ID3 태그를 제외한 첫 프레임부터 센다.
// 표지까지 메모리에 올리지 않고 태그 길이와 첫 프레임의 앞부분만 읽는다.
internal fun isShortMp3(channel: FileChannel): Boolean {
    val size = channel.size()
    if (size < 10) return false
    val header = ByteBuffer.allocate(52)
    if (!channel.readAt(0, header, 10)) return false
    var start = 0L
    if (header.getInt(0) ushr 8 == 0x494433) {
        if (header.get(3).toInt() !in 2..4) return false
        var tagSize = 0L
        for (index in 6..9) {
            val part = header.get(index).toInt()
            if (part < 0) return false
            tagSize = (tagSize shl 7) + part
        }
        start = 10 + tagSize
    }
    if (!channel.readAt(start, header, header.capacity())) return false
    val frame = MpegAudioUtil.Header()
    if (!frame.setForHeaderData(header.getInt(0)) || frame.mimeType != MimeTypes.AUDIO_MPEG) return false
    if (size - start < frame.frameSize) return false

    val mono = frame.channels == 1
    val offset = when {
        frame.version == 3 -> if (mono) 21 else 36
        else -> if (mono) 13 else 21
    }
    val marker = header.getInt(offset)
    if (marker != 0x58696E67 && marker != 0x496E666F) return false // Xing 또는 Info
    val flags = header.getInt(offset + 4)
    if (flags and 2 == 0 || flags and 15 != flags) return false
    val hasFrameCount = flags and 1 != 0
    val sizeOffset = offset + if (hasFrameCount) 12 else 8
    val expected = header.getInt(sizeOffset).toLong() and 0xffffffffL
    val actual = size - start
    return actual < expected && (expected - actual) * 100 > expected * 3
}

private fun FileChannel.readAt(offset: Long, buffer: ByteBuffer, count: Int): Boolean {
    buffer.clear()
    buffer.limit(count)
    while (buffer.hasRemaining()) {
        if (read(buffer, offset + buffer.position()) <= 0) return false
    }
    buffer.flip()
    return true
}

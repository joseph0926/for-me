package dev.forme.video.player

import android.content.ContentResolver
import android.media.MediaFormat
import android.net.Uri

/**
 * 하드웨어 대신 CPU로 풀 영상인지 정한다. CPU로 풀면 정확한 이동이 빨라지지만 재생 중 CPU를 더 쓴다.
 * 이득과 재생 부담을 함께 잰 1080p 이하 H.264만 해당한다. 근거는 docs/verification.md의 0.16.0 절에 있다.
 */
internal fun prefersCpuDecoding(mime: String?, width: Int, height: Int): Boolean =
    mime == MediaFormat.MIMETYPE_VIDEO_AVC &&
        // 1080줄 영상은 16의 배수인 1088줄로 저장되기도 한다.
        minOf(width, height) in 1..1088 && maxOf(width, height) <= 1920

/** 형식을 읽지 못하면 false를 돌려 하드웨어에 맡긴다. */
internal fun readPrefersCpuDecoding(resolver: ContentResolver, uri: Uri): Boolean =
    readVideoTrack(resolver, uri) { _, format ->
        prefersCpuDecoding(
            format.getString(MediaFormat.KEY_MIME),
            format.getInteger(MediaFormat.KEY_WIDTH),
            format.getInteger(MediaFormat.KEY_HEIGHT),
        )
    } ?: false

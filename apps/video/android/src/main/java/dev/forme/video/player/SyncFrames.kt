package dev.forme.video.player

import android.content.ContentResolver
import android.media.MediaExtractor
import android.net.Uri
import kotlin.math.abs

// 실기기에서 이동 지연과 개선을 모두 확인한 모델에만 적용한다.
internal fun useSmoothSeeking(manufacturer: String, model: String): Boolean =
    manufacturer.equals("samsung", ignoreCase = true) && model == "SM-A165N"

internal data class SyncFrames(val beforeMs: Long = -1, val afterMs: Long = -1)

// 조회 중에도 재생이 진행되므로 입력 당시와 요청 직전의 위치를 모두 확인한다.
internal fun chooseSyncFrame(
    startMs: Long, nowMs: Long, targetMs: Long, durationMs: Long, frames: SyncFrames,
): Long {
    if (targetMs <= 0 || targetMs >= durationMs || targetMs == startMs) return targetMs
    val forward = targetMs > startMs
    if (forward && nowMs >= targetMs) return nowMs
    return listOf(frames.beforeMs, frames.afterMs)
        .filter { it in 0 until durationMs }
        .filter { if (forward) it > maxOf(startMs, nowMs) else it < minOf(startMs, nowMs) }
        .minByOrNull { abs(it - targetMs) } ?: targetMs
}

internal fun readSyncFrames(resolver: ContentResolver, uri: Uri, targetMs: Long): SyncFrames =
    readVideoTrack(resolver, uri) { extractor, _ ->
        fun locate(mode: Int): Long {
            extractor.seekTo(targetMs * 1000, mode)
            val timeUs = extractor.sampleTime
            if (timeUs < 0 || extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC == 0) return -1
            return (timeUs + 999) / 1000
        }
        SyncFrames(locate(MediaExtractor.SEEK_TO_PREVIOUS_SYNC), locate(MediaExtractor.SEEK_TO_NEXT_SYNC))
    } ?: SyncFrames()

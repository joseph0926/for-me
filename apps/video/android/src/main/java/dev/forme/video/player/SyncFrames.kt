package dev.forme.video.player

import android.content.ContentResolver
import android.media.MediaExtractor
import android.net.Uri
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlin.math.abs

// 실기기에서 이동 지연과 개선을 모두 확인한 모델에만 적용한다.
internal fun useSmoothSeeking(manufacturer: String, model: String): Boolean =
    manufacturer.equals("samsung", ignoreCase = true) && model == "SM-A165N"

internal data class SyncFrames(val beforeMs: Long = -1, val afterMs: Long = -1)

// 조회 중에도 재생이 진행되므로 입력 당시와 요청 직전의 위치를 모두 확인한다.
internal fun chooseSyncFrame(
    startMs: Long, nowMs: Long, targetMs: Long, durationMs: Long, frames: SyncFrames,
    maxErrorMs: Long = Long.MAX_VALUE,
): Long {
    if (targetMs <= 0 || targetMs >= durationMs || targetMs == startMs) return targetMs
    val forward = targetMs > startMs
    if (forward && nowMs >= targetMs) return nowMs
    return listOf(frames.beforeMs, frames.afterMs)
        .filter { it in 0 until durationMs }
        .filter { if (forward) it > maxOf(startMs, nowMs) else it < minOf(startMs, nowMs) }
        .filter { abs(it - targetMs) <= maxErrorMs }
        .minByOrNull { abs(it - targetMs) } ?: targetMs
}

/**
 * 끄는 손이 [fromMs]에서 [targetMs]로 가는 동안 보여 줄 기준 장면. 손이 지나온 쪽에서 가장 가까운 장면이고,
 * 지금 보이는 [shownMs]가 목표에 더 가까우면 null이다. 그래서 천천히 끌거나 손이 떨려도 그림이 앞뒤로 오가지 않는다.
 */
internal fun choosePreviewFrame(fromMs: Long, targetMs: Long, shownMs: Long, frames: SyncFrames): Long? =
    (if (targetMs >= fromMs) frames.beforeMs else frames.afterMs)
        .takeIf { it >= 0 && abs(it - targetMs) < abs(shownMs - targetMs) }

/**
 * 재생 중인 파일에서 기준 장면을 찾는다. 긴 영상은 파일 구조를 읽는 데만 시간이 걸리므로 처음 찾을 때 연 파일을 [close]까지 다시 쓴다.
 */
internal class SyncFrameFinder(private val resolver: ContentResolver, private val uri: Uri) {
    // 취소한 조회도 파일 읽기가 끝날 때까지는 돌고 있다. 조회와 정리가 같은 파일을 동시에 만지지 않게 한다.
    private val file = Mutex()
    private var extractor: MediaExtractor? = null
    private var closed = false

    suspend fun find(targetMs: Long): SyncFrames = withContext(Dispatchers.IO) {
        file.withLock {
            if (closed) return@withLock SyncFrames()
            val source = extractor ?: openVideoTrack(resolver, uri)?.also { extractor = it } ?: return@withLock SyncFrames()
            try {
                SyncFrames(
                    source.syncFrameMs(targetMs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC),
                    source.syncFrameMs(targetMs, MediaExtractor.SEEK_TO_NEXT_SYNC),
                )
            } catch (_: RuntimeException) {
                SyncFrames()
            }
        }
    }

    /** 진행 중인 조회가 끝난 뒤 닫는다. 화면을 닫는 쪽은 기다리지 않는다. */
    fun close() {
        CoroutineScope(Dispatchers.IO).launch {
            file.withLock {
                closed = true
                extractor?.release()
                extractor = null
            }
        }
    }
}

private fun MediaExtractor.syncFrameMs(targetMs: Long, mode: Int): Long {
    seekTo(targetMs * 1000, mode)
    val timeUs = sampleTime
    if (timeUs < 0 || sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC == 0) return -1
    return (timeUs + 999) / 1000
}

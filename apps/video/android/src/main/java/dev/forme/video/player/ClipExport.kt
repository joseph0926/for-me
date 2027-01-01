package dev.forme.video.player

import android.content.ContentResolver
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.DocumentsContract
import dev.forme.video.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.FileDescriptor
import java.io.IOException
import java.nio.ByteBuffer

/** 새 영상에 넣을 원본의 구간. [startMs]는 기준 장면의 시각이다. */
internal data class ClipRange(val startMs: Long, val endMs: Long) {
    val lengthMs get() = endMs - startMs
}

internal enum class ClipContainer(val extension: String, val mimeType: String, val muxerFormat: Int) {
    Mp4("mp4", "video/mp4", MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4),
    WebM("webm", "video/webm", MediaMuxer.OutputFormat.MUXER_OUTPUT_WEBM),
}

private val MP4_VIDEO = setOf(MediaFormat.MIMETYPE_VIDEO_AVC, MediaFormat.MIMETYPE_VIDEO_HEVC,
    MediaFormat.MIMETYPE_VIDEO_MPEG4, MediaFormat.MIMETYPE_VIDEO_H263)
private val MP4_AUDIO = setOf(MediaFormat.MIMETYPE_AUDIO_AAC, MediaFormat.MIMETYPE_AUDIO_AMR_NB,
    MediaFormat.MIMETYPE_AUDIO_AMR_WB)
private val WEBM_VIDEO = setOf(MediaFormat.MIMETYPE_VIDEO_VP8, MediaFormat.MIMETYPE_VIDEO_VP9)

/** 다시 압축하지 않고 모든 음성과 함께 담을 수 있는 파일 형식. 하나라도 담지 못하면 null이다. */
internal fun chooseClipContainer(video: String, audio: List<String>, sdk: Int): ClipContainer? = when {
    (video in MP4_VIDEO || video == MediaFormat.MIMETYPE_VIDEO_AV1 && sdk >= 34) && MP4_AUDIO.containsAll(audio) ->
        ClipContainer.Mp4
    // WebM에는 음성을 하나만 담을 수 있다.
    video in WEBM_VIDEO && audio.size <= 1 && audio.all {
        it == MediaFormat.MIMETYPE_AUDIO_VORBIS || it == MediaFormat.MIMETYPE_AUDIO_OPUS && sdk >= 29
    } -> ClipContainer.WebM
    else -> null
}

internal sealed interface ClipSupport {
    data class Ready(val container: ClipContainer) : ClipSupport
    data class Unsupported(val message: Int) : ClipSupport
}

/**
 * Android는 AC-3처럼 기기가 모르는 음성 트랙을 목록에서 조용히 뺀다. 소리 없는 영상이 저장되지 않게
 * 재생기가 찾은 음성 수 [playerAudioTracks]와 비교한다.
 */
internal suspend fun readClipSupport(
    resolver: ContentResolver, uri: Uri, playerAudioTracks: Int,
): ClipSupport = withContext(Dispatchers.IO) {
    val extractor = openVideoTrack(resolver, uri) ?: return@withContext ClipSupport.Unsupported(R.string.clip_unreadable)
    try {
        val video = extractor.trackMime(extractor.sampleTrackIndex)
        val audio = (0 until extractor.trackCount).map(extractor::trackMime).filter { it.startsWith("audio/") }
        if (audio.size < playerAudioTracks) return@withContext ClipSupport.Unsupported(R.string.clip_audio_unsupported)
        chooseClipContainer(video, audio, Build.VERSION.SDK_INT)?.let(ClipSupport::Ready)
            ?: ClipSupport.Unsupported(R.string.clip_format_unsupported)
    } catch (_: RuntimeException) {
        ClipSupport.Unsupported(R.string.clip_unreadable)
    } finally {
        extractor.release()
    }
}

/** 구간 끝. [endUs] 앞의 장면만 담고, 담는 순서로 마지막인 장면의 시각이 [lastVideoUs]다. */
internal data class ClipEnd(val endUs: Long, val lastVideoUs: Long)

/** 간격을 알 수 없는 한 장짜리 구간에 쓰는 장면 길이. */
private const val DEFAULT_FRAME_US = 33_333L

/**
 * 파일에 담긴 순서의 장면 시각 [times]에서 [limitUs]를 넘지 않는 끝을 고른다.
 * 먼저 담긴 뒤쪽 장면을 참조해 푸는 장면이 있으므로, 한도를 넘는 장면이 처음 나오면 그 앞에서 멈춘다.
 * 그 뒤에 담긴 몇 장(보통 0.1초 이하)은 한도 안의 시각이라도 풀 수 없어 뺀다.
 */
internal fun findClipEnd(times: Sequence<Long>, limitUs: Long): ClipEnd? {
    var latest = -1L
    var beforeLatest = -1L
    var last = -1L
    var reachedLimit = false
    for (time in times) {
        if (time >= limitUs) {
            reachedLimit = true
            break
        }
        last = time
        if (time > latest) {
            beforeLatest = latest
            latest = time
        } else if (time > beforeLatest) {
            beforeLatest = time
        }
    }
    if (latest < 0) return null
    val frameUs = if (beforeLatest >= 0) latest - beforeLatest else DEFAULT_FRAME_US
    val videoEndUs = latest + frameUs
    // 영상의 끝까지 고른 구간은 영상보다 조금 긴 소리도 끝까지 담는다.
    return ClipEnd(if (reachedLimit) videoEndUs else maxOf(videoEndUs, limitUs), last)
}

internal class ClipTargetExistsException : IOException()

/**
 * [clips]를 순서대로 이어 [target]에 저장한다. 압축을 풀지 않고 복사하므로 화질은 원본과 같다.
 * [target]은 방금 만든 빈 문서여야 한다. 취소하거나 실패하면 쓰다 만 문서를 지운다.
 */
internal suspend fun exportClips(
    resolver: ContentResolver, source: Uri, target: Uri, container: ClipContainer, clips: List<ClipRange>,
    onProgress: (percent: Int) -> Unit,
) = withContext(Dispatchers.IO) {
    val output = resolver.openFileDescriptor(target, "rw") ?: throw IOException("Cannot open clip target")
    output.use {
        // 시스템 저장 창은 기존 파일을 덮어쓰도록 고를 수도 있다. 원본이나 다른 영상을 망가뜨리지 않는다.
        if (output.statSize > 0) throw ClipTargetExistsException()
        var finished = false
        try {
            ClipWriter(resolver, source, output.fileDescriptor, container).use { it.write(clips, onProgress) }
            finished = true
        } finally {
            if (!finished) deleteIncomplete(resolver, target)
        }
    }
}

private fun deleteIncomplete(resolver: ContentResolver, target: Uri) {
    try {
        DocumentsContract.deleteDocument(resolver, target)
    } catch (_: IOException) {
        // 지우지 못해도 처음 실패한 이유를 그대로 알린다.
    } catch (_: RuntimeException) {
    }
}

private class ClipWriter(
    resolver: ContentResolver, source: Uri, target: FileDescriptor, container: ClipContainer,
) : AutoCloseable {
    /** 구간의 경계를 찾을 때만 쓴다. 복사 중인 [samples]의 읽기 위치를 건드리지 않는다. */
    private val frames: MediaExtractor
    private val samples: MediaExtractor
    private val muxer: MediaMuxer
    private val videoTrack: Int
    private val outputTracks: Map<Int, Int>
    private val endOfSequence: ByteArray?
    private var buffer: ByteBuffer
    private val info = MediaCodec.BufferInfo()

    init {
        val opened = mutableListOf<() -> Unit>()
        try {
            frames = openVideoTrack(resolver, source) ?: throw IOException("Cannot read video track")
            opened += frames::release
            samples = openVideoTrack(resolver, source) ?: throw IOException("Cannot read video track")
            opened += samples::release
            muxer = MediaMuxer(target, container.muxerFormat)
            opened += muxer::release
            videoTrack = samples.sampleTrackIndex
            val tracks = (0 until samples.trackCount)
                .filter { it == videoTrack || samples.trackMime(it).startsWith("audio/") }
            outputTracks = tracks.associateWith { muxer.addTrack(samples.getTrackFormat(it)) }
            tracks.forEach(samples::selectTrack)
            val video = samples.getTrackFormat(videoTrack)
            if (video.containsKey(MediaFormat.KEY_ROTATION)) {
                muxer.setOrientationHint(video.getInteger(MediaFormat.KEY_ROTATION))
            }
            endOfSequence = HEVC_END_OF_SEQUENCE.takeIf { samples.trackMime(videoTrack) == MediaFormat.MIMETYPE_VIDEO_HEVC }
            val largestSample = tracks.maxOf {
                val format = samples.getTrackFormat(it)
                if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE) else 0
            }
            buffer = ByteBuffer.allocateDirect(maxOf(largestSample, MIN_BUFFER_BYTES))
            muxer.start()
        } catch (error: Exception) {
            opened.asReversed().forEach { it() }
            throw error
        }
    }

    suspend fun write(clips: List<ClipRange>, onProgress: (percent: Int) -> Unit) {
        val totalUs = clips.sumOf { it.lengthMs } * 1_000
        var offsetUs = 0L
        var reportedAtMs = 0L
        for (clip in clips) {
            val startUs = frames.syncFrameAtOrBefore(clip.startMs * 1_000) ?: throw IOException("No sync frame")
            val limitUs = clip.endMs * 1_000
            // 한도가 기준 장면과 같아도 그 앞의 장면부터 읽는다.
            frames.seekTo(limitUs - 1, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            val end = findClipEnd(frameTimes(), limitUs) ?: throw IOException("Empty clip")
            copy(startUs, end, offsetUs) { writtenUs ->
                val nowMs = SystemClock.elapsedRealtime()
                if (nowMs - reportedAtMs >= PROGRESS_INTERVAL_MS) {
                    reportedAtMs = nowMs
                    onProgress((writtenUs * 100 / totalUs).toInt().coerceIn(0, 100))
                }
            }
            offsetUs += end.endUs - startUs
        }
        // 마지막 색인을 쓰지 못하면 예외가 나며, 그 파일은 재생할 수 없다.
        muxer.stop()
    }

    private fun frameTimes() = sequence {
        while (frames.sampleTrackIndex >= 0) {
            yield(frames.sampleTime)
            frames.advance()
        }
    }

    private suspend fun copy(startUs: Long, end: ClipEnd, offsetUs: Long, onWritten: (writtenUs: Long) -> Unit) {
        // 고른 시각이 아니라 기준 장면으로 옮겨야 그 사이의 소리도 읽는다.
        samples.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
        var videoFinished = false
        while (true) {
            currentCoroutineContext().ensureActive()
            val track = samples.sampleTrackIndex
            val timeUs = samples.sampleTime
            if (track < 0 || timeUs > end.endUs + TRACK_SKEW_US) return
            val isVideo = track == videoTrack
            if (isVideo && timeUs >= end.endUs) videoFinished = true
            if (timeUs in startUs until end.endUs && !(isVideo && videoFinished)) {
                val sync = samples.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0
                var size = readSample()
                if (isVideo && timeUs == end.lastVideoUs && endOfSequence != null) size = append(endOfSequence, size)
                info.set(0, size, offsetUs + timeUs - startUs, if (sync) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
                muxer.writeSampleData(outputTracks.getValue(track), buffer, info)
                if (isVideo) onWritten(info.presentationTimeUs)
            }
            samples.advance()
        }
    }

    private fun readSample(): Int {
        if (Build.VERSION.SDK_INT >= 28 && samples.sampleSize + HEVC_END_OF_SEQUENCE.size > buffer.capacity()) {
            buffer = ByteBuffer.allocateDirect(samples.sampleSize.toInt() * 2)
        }
        buffer.clear()
        return samples.readSampleData(buffer, 0)
    }

    private fun append(bytes: ByteArray, size: Int): Int {
        buffer.clear()
        buffer.position(size)
        buffer.put(bytes)
        buffer.clear()
        return size + bytes.size
    }

    override fun close() {
        muxer.release()
        samples.release()
        frames.release()
    }

    private companion object {
        /**
         * HEVC 구간 끝에 붙이는 영상 끝 표시. 없으면 재생기가 다음 구간의 장면 번호를 앞 구간에 이어 세어
         * 이음매에서 장면 순서가 뒤바뀐다.
         */
        val HEVC_END_OF_SEQUENCE = byteArrayOf(0, 0, 0, 1, 0x48, 1)
        const val MIN_BUFFER_BYTES = 4 shl 20
        /** 진행률을 더 자주 그리면 그리는 일이 복사를 늦춘다. */
        const val PROGRESS_INTERVAL_MS = 250L
        /** 순서를 바꿔 담은 장면과 소리가 서로 앞서 나올 수 있는 최대 시간. */
        const val TRACK_SKEW_US = 1_000_000L
    }
}

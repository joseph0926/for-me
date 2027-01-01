package dev.forme.video.player

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.database.sqlite.SQLiteException
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.DocumentsContract
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import dev.forme.video.R
import dev.forme.video.data.FolderQueue
import dev.forme.video.data.PlaybackRecord
import dev.forme.video.data.PlaybackRepository
import dev.forme.video.data.VideoDocument
import dev.forme.video.data.openVideoDocument
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.videolan.libvlc.LibVLC
import org.videolan.libvlc.Media
import org.videolan.libvlc.MediaPlayer
import org.videolan.libvlc.interfaces.IMedia
import org.videolan.libvlc.interfaces.IVLCVout
import org.videolan.libvlc.util.VLCVideoLayout
import java.io.IOException
import kotlin.math.abs

/**
 * 재생 중 가로로 끈 손을 이 시간 안에 떼면 재생을 멈추지 않고 손을 뗄 때 한 번만 이동한다.
 * 넘기면 일시정지하고 중간 장면을 보여 준다. 실제 휴대폰에서 재기 전의 임시값이며 근거는 docs/seek-player-strategies.md에 있다.
 */
private const val SHORT_DRAG_LIMIT_MS = 400L

/** A16에서 재생 중 10초 이동이 받아들이는 도착 오차. 이 안에 기준 장면이 없으면 정확히 이동한다. */
private const val MAX_SKIP_ERROR_MS = 5_000L

/** 영상 자리의 크기가 더 바뀌지 않는다고 보기까지 기다리는 시간. */
private const val RESIZE_SETTLE_MS = 200L

/** 끄는 동안 고른 시각의 장면을 새로 요청하는 간격. */
private const val PREVIEW_INTERVAL_MS = 100L

/** A16에서 끌기 시작해 첫 장면을 고르기까지 두는 시간. 손이 어느 쪽으로 가는지 알 만큼만 기다린다. */
private const val FIRST_SYNC_PREVIEW_MS = 30L

/** A16에서 끄는 동안 보여 줄 장면을 새로 고르는 간격. 더 잦으면 앞에 요청한 장면이 나오기 전에 취소된다. */
private const val SYNC_PREVIEW_INTERVAL_MS = 200L

/** A16에서 끌던 손이 이만큼 머물면 고른 시각의 장면을 보여 준다. */
private const val PREVIEW_SETTLE_MS = 200L

/** A16에서 손이 떨리거나 천천히 움직일 때 정확한 장면을 다시 요청하는 간격. 앞 요청이 그림을 낼 시간을 준다. */
private const val EXACT_PREVIEW_INTERVAL_MS = 800L

/**
 * 영상의 끝을 고르면 미리 읽는 양에 이만큼을 더해 앞선 장면을 요청한다. 음성과 영상의 길이가 조금 달라도 파일 끝에 닿지 않을 여유다.
 * 멈춘 채 파일 끝까지 읽으면 재생기가 마지막 그림을 놓지 않아 다른 위치를 골라도 그대로 남는다(QA-045).
 * 길이와 같은 시각을 요청하면 MKV는 옮기지 못한 채 푸는 상태만 비워 다음 기준 장면까지 깨진 그림을 낸다(QA-048).
 */
private const val END_MARGIN_MS = 500L

/** 멈춘 채 보여 줄 영상을 연 뒤 출력 화면을 기다리는 한도. 넘기면 그냥 멈춰, 풀지 못하는 영상이 소리만 재생하지 않게 한다. */
private const val VOUT_WAIT_LIMIT_MS = 1_000L

/** 새로 연 영상을 멈춘 뒤 풀던 장면이 마저 나올 때까지 두는 시간. */
private const val DECODER_SETTLE_MS = 100L

/** 영상 형식을 읽는 데 이보다 오래 걸리면 기다리지 않고 하드웨어로 연다. 클라우드 파일은 읽기가 늦을 수 있다. */
private const val DECODER_LOOKUP_LIMIT_MS = 500L

/** 영상을 고른 뒤 첫 장면이 보일 때까지의 단계. */
enum class PlaybackStartup {
    OpeningFile,
    /** 설치 직후 libVLC가 기기 글꼴 캐시를 만드는 중이다. */
    PreparingFonts,
    /** 재생기는 준비됐지만 아직 영상 출력이 시작되지 않아 화면이 검다. */
    WaitingForPicture,
    /** 첫 장면이 나왔거나, 멈춤, 종료, 오류로 더 기다리지 않는다. */
    Finished,
}

data class PlaybackUiState(
    val title: String = "",
    val startup: PlaybackStartup = PlaybackStartup.OpeningFile,
    val playing: Boolean = false,
    val durationMs: Long = 0,
    val seekable: Boolean = false,
    val error: Int? = null,
    val ended: Boolean = false,
    /** 화면에 보이는 영상의 가로 대 세로 비율. 영상 출력이 준비되기 전에는 null이다. */
    val videoAspect: Float? = null,
) {
    /** 재생기가 아직 없어 재생 조작을 받을 수 없는 동안이다. */
    val loading: Boolean
        get() = startup == PlaybackStartup.OpeningFile || startup == PlaybackStartup.PreparingFonts
}

class VlcPlayback(
    private val context: Context,
    private val repository: PlaybackRepository,
    private val uri: Uri,
    private val accessUri: Uri,
    folder: FolderQueue?,
    private val wantsToPlay: () -> Boolean,
    private val changePlayIntent: (Boolean) -> Unit,
    private val writeGeneration: Long = repository.generation(uri.toString()),
    private var rate: Float = 1f,
    private var videoScale: VideoScale = VideoScale.Fit,
) {
    var state by mutableStateOf(PlaybackUiState())
        private set
    /** 재생 중 계속 바뀌므로 [state]와 나눠, 시각을 보여 주는 곳만 다시 그리게 한다. */
    var positionMs by mutableLongStateOf(0L)
        private set
    private var lib: LibVLC? = null
    private var player: MediaPlayer? = null
    internal val subtitles = SubtitleControls(context, uri, folder) { player }
    internal var subtitleSeekRevision by mutableLongStateOf(0L)
        private set

    internal fun subtitleTimeMs(): Long = progress.pendingSeekMs ?: player?.time?.takeIf { it >= 0 } ?: positionMs

    private val replayScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var descriptor: ParcelFileDescriptor? = null
    private var layout: VLCVideoLayout? = null
    private var progress = PlaybackProgress(0)
    private var visible = false
    private var closed = false
    private var needsInitialStart = true
    private var volumeBeforeRestore: Int? = null
    private val seekClock = SeekPlaybackClock(rate)
    private var ended = false
    private var lastSaveAtMs = 0L
    private var seekIssuedFor: Long? = null
    /** 재생기가 목표 뒤로 미리 읽는 시간. */
    private var readAheadMs = 0L
    /**
     * 멈춘 채 보여 줄 영상을 새로 열어 아직 멈추지 않았다. 출력 화면이 생긴 뒤에 멈추고, 그때까지 장면을 요청하지 않는다(QA-047).
     * 출력 화면보다 먼저 멈추면 재생기가 그 화면에는 멈춤을 알리지 않아 늦게 풀린 장면을 버린다.
     * 멈추기 전에 옮기면 풀던 장면이 지워지지 않고 남아 다음에 고른 장면 대신 나온다.
     */
    private var openingPaused = false
    /**
     * 표면을 다시 붙인 뒤 아직 재생하지 않았다. 이때 libVLC는 크기가 바뀌어도 멈춘 그림을 다시 그리지 않고, 같은 위치로
     * 한 번 이동해도 이전 크기로 그린다. 그래서 크기가 바뀌면 표면을 새로 붙인다.
     */
    private var pausedSinceReattach = false
    private val smoothSeeking = useSmoothSeeking(Build.MANUFACTURER, Build.MODEL)
    /** A16에서는 모든 영상을 CPU로 푼다. 다른 기기는 [open]에서 영상 형식을 보고 정한다. */
    private var decodeOnCpu = smoothSeeking
    private val syncFrames = SyncFrameFinder(context.contentResolver, accessUri)
    private var syncLookup: Job? = null
    /** 기준 장면을 찾는 동안의 목표. 이어서 누른 10초 이동은 여기서부터 센다. */
    private var lookupTargetMs: Long? = null
    private var scrubbing = false
    private var previewScheduled = false
    /** 재생기에 마지막으로 요청한 장면의 시각. 끄는 동안에는 지금 보이는 그림으로 여긴다. */
    private var shownFrameMs = 0L
    /** 끄는 동안 앞서 장면을 고를 때의 위치. 손이 가는 방향을 여기서부터 잰다. */
    private var previewedMs = 0L
    private var exactPreviewAtMs = 0L
    private var previewLookup: Job? = null
    private val handler = Handler(Looper.getMainLooper())
    private val previewSeek = Runnable {
        previewScheduled = false
        if (smoothSeeking) previewSyncFrame() else applySeek()
    }
    private val settlePreview = Runnable { previewExactFrame() }
    private val pauseWithoutVout = Runnable { if (openingPaused) player?.pause() }
    private val finishOpeningPaused = Runnable {
        openingPaused = false
        player?.let { requestFrame(it, progress.positionMs) }
    }
    /** 재생 중 시작한 가로 끌기가 아직 짧은 끌기일 때의 목표 위치. 중간 장면 미리보기로 넘어가면 null이다. */
    private var heldDragTargetMs: Long? = null
    private val startDragPreview = Runnable {
        heldDragTargetMs?.let { target ->
            heldDragTargetMs = null
            previewSeek(target)
        }
    }
    private var receiverRegistered = false
    private val audio = context.getSystemService(AudioManager::class.java)
    private val focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build())
        .setOnAudioFocusChangeListener { focus ->
            if (focus < 0) pauseByUser()
        }.build()
    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) pauseByUser()
        }
    }

    suspend fun open() {
        var opened: VideoDocument? = null
        try {
            if (closed) return
            ContextCompat.registerReceiver(context, noisyReceiver,
                IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
            receiverRegistered = true
            val saved = repository.find(uri.toString())
            // 파일을 열지 못해도 오류 화면에 저장된 파일 이름을 보인다. 다른 앱에서 연 화면은 최근 목록을 읽기 전에 여기까지 온다.
            saved?.let { state = state.copy(title = it.title) }
            val document = withContext(Dispatchers.IO) {
                try {
                    openVideoDocument(context.contentResolver, accessUri,
                        saved?.title ?: context.getString(R.string.app_name)).also { opened = it }
                } catch (error: IllegalArgumentException) {
                    // 폴더 아래의 문서가 이동하면 제공자가 파일 없음 대신 이 예외를 반환하기도 한다.
                    throw IOException("Cannot open video document", error)
                }
            }
            if (closed) return
            descriptor = document.descriptor
            opened = null
            progress = PlaybackProgress(saved?.positionMs ?: 0)
            positionMs = progress.positionMs
            state = state.copy(title = document.title)
            if (FontCacheWarmup.preparing) {
                state = state.copy(startup = PlaybackStartup.PreparingFonts)
                FontCacheWarmup.awaitFinished()
                if (closed) return
            }
            // 재생기를 만드는 동안 함께 읽어 첫 장면이 늦어지지 않게 한다. 순서대로만 읽는 연결은 두 번 열지 않는다.
            val decoderLookup = if (!decodeOnCpu && document.descriptor.statSize >= 0) {
                replayScope.async(Dispatchers.IO) { readPrefersCpuDecoding(context.contentResolver, accessUri) }
            } else null
            val engine = LibVLC(context, arrayListOf("--no-video-title-show"))
            lib = engine
            val mediaPlayer = MediaPlayer(engine)
            player = mediaPlayer
            subtitles.restore()
            mediaPlayer.setEventListener { event -> if (!closed) handleEvent(event) }
            layout?.let(::attachPlayerViews)
            if (decoderLookup != null) {
                decodeOnCpu = withTimeoutOrNull(DECODER_LOOKUP_LIMIT_MS) { decoderLookup.await() } ?: false
                if (closed) return
            }
            state = state.copy(startup = PlaybackStartup.WaitingForPicture)
            playIfRequested()
        } catch (error: CancellationException) {
            throw error
        } catch (_: SQLiteException) {
            fail(R.string.storage_failed)
        } catch (_: SecurityException) {
            fail(R.string.file_unavailable)
        } catch (_: IOException) {
            fail(R.string.file_unavailable)
        } catch (_: RuntimeException) {
            fail(R.string.playback_failed)
        } finally {
            opened?.close()
        }
    }

    fun attach(view: VLCVideoLayout) {
        layout = view
        view.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            val resized = right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop
            if (pausedSinceReattach && resized) {
                handler.removeCallbacks(reattachAfterResize)
                handler.postDelayed(reattachAfterResize, RESIZE_SETTLE_MS)
            }
        }
        attachPlayerViews(view)
        playIfRequested()
    }

    private fun attachPlayerViews(view: VLCVideoLayout) {
        val active = player ?: return
        // SurfaceView로 내보낸다. 영상이 앱 화면 그리기와 따로 합성되어 조작을 띄울 때 덜 끊긴다(QA-039, A16 실험 앱 체감과
        // 가상 기기 측정). 대신 화면이 가려지면 표면이 사라지므로 다시 보일 때 [reattachViews]로 연결한다.
        active.attachViews(view, null, true, false)
        // 끝난 영상을 다시 열 때도 출력 화면을 새로 붙이므로 고른 화면 모드를 함께 적용한다.
        active.videoScale = videoScale.vlcType
    }

    /**
     * 회전하거나 시스템 막대가 숨는 동안에는 크기가 여러 번 바뀌므로 멎은 뒤에 한 번만 붙인다. 처음 크기로 돌아와도 그사이
     * 그림이 사라질 수 있어 붙인다. 표면의 크기는 붙일 때도 바뀌어 되풀이되므로 [layout]의 크기를 본다.
     */
    private val reattachAfterResize = Runnable { if (pausedSinceReattach) reattachViews() }

    /** 재생기가 찾은 음성 수. Android가 읽지 못하는 형식의 음성도 센다. */
    internal fun audioTrackCount(): Int = player?.audioTracks.orEmpty().count { it.id >= 0 }

    fun setVideoScale(scale: VideoScale) {
        videoScale = scale
        player?.videoScale = scale.vlcType
    }

    /**
     * SurfaceView의 표면은 홈이나 파일 선택기로 화면이 가려지면 사라지고, libVLC는 영상 출력 연결을 끊은 뒤 다시 잇지 않는다.
     * 다시 보일 때 끊긴 연결만 새로 붙인다. 붙어 있으면 그대로 두어 처음 열 때는 아무것도 하지 않는다.
     *
     * 다시 붙이면 libVLC가 껐던 영상 트랙을 켜는데, 디코더가 기준 화면이 아닌 곳부터 받아 다음 기준 화면까지
     * 검거나 깨진 장면이 남는다(가상 기기에서 약 5초). 표면이 준비되면 지금 위치로 정확히 다시 이동해
     * 디코더가 기준 화면부터 읽게 한다. libVLC가 알려 준 현재 시각이나 대기 중인 이동 목표로 가므로 이어보기 위치는 바뀌지 않는다.
     */
    private fun reattachViews() {
        val active = player ?: return
        val view = layout ?: return
        active.detachViews()
        active.vlcVout.addCallback(object : IVLCVout.Callback {
            override fun onSurfacesCreated(vlcVout: IVLCVout) {
                vlcVout.removeCallback(this)
                // 영상 트랙은 이 알림 뒤에 libVLC가 켜므로 그다음 차례에 이동한다.
                handler.post { if (player === active) redecodeCurrentPicture(active) }
            }

            override fun onSurfacesDestroyed(vlcVout: IVLCVout) = Unit
        })
        attachPlayerViews(view)
        pausedSinceReattach = true
    }

    private fun redecodeCurrentPicture(active: MediaPlayer) {
        if (closed || ended || scrubbing || !state.seekable) return
        // 멈춘 동안에는 시간 알림이 없어 앞선 이동이 아직 대기 중일 수 있다. 그때는 그 목표로 다시 이동한다.
        if (progress.pendingSeekMs != null) {
            seekIssuedFor = null
        } else {
            selectPosition(active.time.takeIf { it >= 0 } ?: return)
        }
        applySeek()
    }

    fun setVisible(visible: Boolean) {
        this.visible = visible
        if (visible) {
            if (player?.vlcVout?.areViewsAttached() == false) reattachViews()
            playIfRequested()
        } else {
            cancelSyncLookup()
            seekClock.pause(SystemClock.elapsedRealtime())
            endPreview()
            scrubbing = false
            cancelDragHold()
            save()
            player?.pause()
            state = state.copy(playing = false)
            audio.abandonAudioFocusRequest(focusRequest)
        }
    }

    fun setRate(rate: Float) {
        seekClock.setRate(rate, SystemClock.elapsedRealtime())
        this.rate = rate
        player?.rate = rate
    }

    fun togglePlayback() {
        // 탐색 직후 엔진이 아직 멈춰 있어도 화면에 표시한 재생 의도를 전환한다.
        if (wantsToPlay() && state.error == null) pauseByUser() else {
            changePlayIntent(true)
            playIfRequested()
        }
    }

    private fun pauseByUser() {
        cancelSyncLookup()
        if (closed) return
        changePlayIntent(false)
        seekClock.pause(SystemClock.elapsedRealtime())
        player?.pause()
        state = state.copy(playing = false)
        save()
        audio.abandonAudioFocusRequest(focusRequest)
    }

    private fun playIfRequested() {
        if (closed || !visible || layout == null || state.loading || scrubbing) return
        val active = player ?: return
        if (state.error != null && state.error != R.string.audio_focus_failed) return
        if (!wantsToPlay() && !needsInitialStart) return
        if (wantsToPlay() && audio.requestAudioFocus(focusRequest) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
            state = state.copy(error = R.string.audio_focus_failed)
            return
        }
        state = state.copy(error = null)
        if (needsInitialStart) {
            // 멈춘 화면도 첫 장면을 얻으려면 입력을 열어야 한다. 준비 중에는 이 재생기의 소리만 끈다.
            if (!wantsToPlay()) {
                val volume = active.volume
                if (volume >= 0 && active.setVolume(0) == 0) volumeBeforeRestore = volume
            }
            setMedia(active, progress.positionMs)
            needsInitialStart = false
        }
        if (wantsToPlay()) {
            volumeBeforeRestore?.let {
                active.setVolume(it)
                volumeBeforeRestore = null
            }
            cancelOpeningPaused()
            seekClock.start(SystemClock.elapsedRealtime())
        }
        if (ended) {
            restartMedia(active, progress.positionMs)
        } else {
            restorePosition()
            active.play()
            // 새로 연 영상을 멈추기 전에 재생을 누르면 이미 재생 상태라 재생 알림이 오지 않는다.
            if (wantsToPlay() && active.isPlaying) state = state.copy(playing = true)
        }
    }

    fun seekFromBar(positionMs: Long, tapped: Boolean) {
        if (!smoothSeeking || !tapped || !state.playing || !wantsToPlay() || scrubbing) {
            previewSeek(positionMs)
            return
        }
        seekToSyncFrame(positionMs)
    }

    /**
     * 현재 위치에서 [deltaMs]만큼 옮기고 실제로 요청한 이동 거리를 돌려준다.
     * A16에서 재생 중이면 목표 가까이의 기준 장면으로 가 화면을 멈추지 않는다. 그 밖에는 고른 시각으로 정확히 간다.
     */
    fun skipBy(deltaMs: Long): Long {
        if (!state.seekable || closed || state.error != null) return 0
        val startMs = lookupTargetMs ?: positionMs
        val targetMs = (startMs + deltaMs).coerceIn(0, state.durationMs.takeIf { it > 0 } ?: Long.MAX_VALUE)
        if (smoothSeeking && state.playing && wantsToPlay() && !scrubbing) {
            seekToSyncFrame(targetMs, MAX_SKIP_ERROR_MS)
        } else {
            previewSeek(targetMs)
            finishSeek()
        }
        return abs(targetMs - startMs)
    }

    private fun cancelSyncLookup() {
        syncLookup?.cancel()
        lookupTargetMs = null
    }

    /** 재생을 멈추지 않고 이동 방향의 기준 장면으로 간다. [maxErrorMs] 안에 없으면 [positionMs]로 정확히 이동한다. */
    private fun seekToSyncFrame(positionMs: Long, maxErrorMs: Long = Long.MAX_VALUE) {
        cancelSyncLookup()
        val start = currentPositionMs()
        lookupTargetMs = positionMs
        syncLookup = replayScope.launch {
            // 연속으로 누르면 앞선 조회를 취소하고 마지막 입력의 결과만 적용한다.
            val frames = syncFrames.find(positionMs)
            lookupTargetMs = null
            if (closed || !visible || !state.playing || !wantsToPlay() || scrubbing ||
                heldDragTargetMs != null || state.error != null || !state.seekable
            ) return@launch
            val now = currentPositionMs()
            val target = chooseSyncFrame(start, now, positionMs, state.durationMs, frames, maxErrorMs)
            // 기준 장면을 이미 골랐으므로 재생기가 더 앞의 장면을 다시 고르지 않게 한다.
            if (target != now) seekOnce(target, fast = false)
        }
    }

    private fun currentPositionMs(): Long = player?.time?.takeIf { it >= 0 } ?: positionMs

    fun previewSeek(positionMs: Long) {
        cancelSyncLookup()
        if (!state.seekable || closed || state.error != null) return
        val starting = !scrubbing
        if (starting) {
            scrubbing = true
            shownFrameMs = currentPositionMs()
            previewedMs = positionMs
            player?.pause()
            state = state.copy(playing = false)
        }
        selectPosition(positionMs)
        if (smoothSeeking) {
            handler.removeCallbacks(settlePreview)
            handler.postDelayed(settlePreview, PREVIEW_SETTLE_MS)
        }
        // 빠른 드래그는 최신 위치로 합치되, 손을 놓을 때는 마지막 위치를 바로 적용한다.
        if (!previewScheduled) {
            previewScheduled = true
            handler.postDelayed(previewSeek, when {
                !smoothSeeking -> PREVIEW_INTERVAL_MS
                starting -> FIRST_SYNC_PREVIEW_MS
                else -> SYNC_PREVIEW_INTERVAL_MS
            })
        }
    }

    /**
     * A16에서 끄는 동안 보여 줄 장면을 고른다. 정확한 장면을 잇달아 요청하면 그림이 나오기 전에 다음 요청이 취소하므로
     * 바로 보여 줄 수 있는 기준 장면을 요청한다. 더 가까운 기준 장면이 없을 만큼 조금 움직이면 지금 그림을 두고
     * 정확한 장면을 뜸하게 요청한다.
     */
    private fun previewSyncFrame() {
        if (previewLookup?.isActive == true) return
        previewLookup = replayScope.launch {
            val targetMs = positionMs
            val frames = syncFrames.find(targetMs)
            if (closed || !visible || !scrubbing) return@launch
            val frame = choosePreviewFrame(previewedMs, targetMs, shownFrameMs, frames)
            previewedMs = targetMs
            if (frame != null) {
                applySeek(frame)
            } else if (SystemClock.elapsedRealtime() - exactPreviewAtMs >= EXACT_PREVIEW_INTERVAL_MS) {
                previewExactFrame()
            }
        }
    }

    private fun previewExactFrame() {
        exactPreviewAtMs = SystemClock.elapsedRealtime()
        applySeek()
    }

    private fun endPreview() {
        handler.removeCallbacks(previewSeek)
        handler.removeCallbacks(settlePreview)
        previewScheduled = false
        previewLookup?.cancel()
    }

    /** 영상 위 가로 끌기를 시작한다. 재생 중이면 짧은 끌기로 보고 원래 영상을 계속 재생한다. */
    fun startDragSeek(positionMs: Long) {
        cancelSyncLookup()
        if (!wantsToPlay() || scrubbing || !state.seekable || closed || state.error != null) return
        heldDragTargetMs = positionMs
        handler.postDelayed(startDragPreview, SHORT_DRAG_LIMIT_MS)
    }

    /** 짧은 끌기 동안에는 목표만 바꾸고, 그 밖에는 중간 장면을 보여 준다. */
    fun dragSeek(positionMs: Long) {
        if (heldDragTargetMs != null) heldDragTargetMs = positionMs else previewSeek(positionMs)
    }

    fun finishSeek() {
        if (closed) return
        heldDragTargetMs?.let { target ->
            cancelDragHold()
            seekOnce(target, fast = true)
            return
        }
        if (!scrubbing) return
        endPreview()
        applySeek()
        scrubbing = false
        save()
        playIfRequested()
    }

    private fun selectPosition(positionMs: Long, fast: Boolean = false) {
        seekClock.reset()
        progress.seek(positionMs, fast)
        subtitleSeekRevision++
        seekIssuedFor = null
        this.positionMs = progress.positionMs
    }

    /** 재생을 멈추지 않고 한 번 이동한다. 짧은 끌기에서만 재생기가 기준 장면을 고른다. */
    private fun seekOnce(positionMs: Long, fast: Boolean) {
        if (!state.seekable || state.error != null) return
        selectPosition(positionMs, fast)
        applySeek()
        save()
        playIfRequested()
    }

    private fun cancelDragHold() {
        handler.removeCallbacks(startDragPreview)
        heldDragTargetMs = null
    }

    /** 고른 위치를 재생기에 요청한다. [frameMs]를 주면 고른 위치는 그대로 두고 화면에만 그 장면을 보여 준다. */
    private fun applySeek(frameMs: Long? = null) {
        val target = progress.pendingSeekMs ?: return
        if (closed || !visible) return
        val active = player ?: return
        if (ended) restartMedia(active, frameMs ?: target) else requestFrame(active, frameMs ?: target)
    }

    private fun setMedia(active: MediaPlayer, startMs: Long) {
        val media = Media(checkNotNull(lib), checkNotNull(descriptor).fileDescriptor)
        try {
            media.setHWDecoderEnabled(!decodeOnCpu, false)
            readAheadMs = when {
                // CPU로 풀 때는 장면 여러 개를 나눠 맡아 함께 풀므로 목표 뒤의 장면까지 받아야 목표 장면이 나온다.
                // 멈춘 동안에는 이만큼만 미리 읽어, 짧으면 위치를 바꿔도 이전 장면이 남는다(QA-047).
                decodeOnCpu -> 500
                // 시스템 파일 선택기가 연 기본 저장소 영상은 위치 이동 후 미리 읽는 분량을 줄인다.
                accessUri.authority == "com.android.externalstorage.documents" &&
                    DocumentsContract.isDocumentUri(context, accessUri) &&
                    DocumentsContract.getDocumentId(accessUri).startsWith("primary:") -> 100
                // 하드웨어로 풀 때 libVLC가 정하는 기본값과 같다.
                else -> 1_500
            }
            media.addOption(":file-caching=$readAheadMs")
            // MKV의 내장 자막 형식은 전용 demux가 읽는다. MP4의 탐색에는 avformat을 유지한다.
            media.addOption(":demux=mkv,avformat,any")
            media.addOption(":start-time=${beforeFileEnd(startMs) / 1000.0}")
            cancelOpeningPaused()
            openingPaused = !wantsToPlay() || scrubbing
            active.media = media
            shownFrameMs = startMs
        } finally {
            media.release()
        }
        // 끝난 영상을 다시 열 때도 영상 출력을 새로 만드므로 첫 장면을 다시 기다린다.
        state = state.copy(startup = PlaybackStartup.WaitingForPicture)
    }

    private fun cancelOpeningPaused() {
        openingPaused = false
        handler.removeCallbacks(pauseWithoutVout)
        handler.removeCallbacks(finishOpeningPaused)
    }

    private fun finishWaitingForPicture() {
        if (state.startup == PlaybackStartup.WaitingForPicture) state = state.copy(startup = PlaybackStartup.Finished)
    }

    /** 끝난 입력과 출력 화면을 다시 연결하되 사용자가 고른 위치는 유지한다. 화면에는 [startMs]의 장면부터 보여 준다. */
    private fun restartMedia(active: MediaPlayer, startMs: Long) {
        active.setEventListener(null)
        active.stop()
        active.detachViews()
        try {
            // fd 입력은 다시 열 때 현재 파일 오프셋을 시작점으로 삼는다.
            Os.lseek(checkNotNull(descriptor).fileDescriptor, 0, OsConstants.SEEK_SET)
        } catch (error: ErrnoException) {
            if (error.errno == OsConstants.ESPIPE) reopenForReplay(active)
            else fail(R.string.file_unavailable)
            return
        }
        ended = false
        state = state.copy(ended = false)
        seekIssuedFor = null
        setMedia(active, startMs)
        layout?.let(::attachPlayerViews)
        active.setEventListener { event -> if (!closed) handleEvent(event) }
        active.play()
    }

    /** 순서대로만 읽을 수 있는 연결은 같은 접근 권한으로 새 입력을 연다. */
    private fun reopenForReplay(active: MediaPlayer) {
        if (state.loading) return
        state = state.copy(startup = PlaybackStartup.OpeningFile, seekable = false)
        replayScope.launch {
            var replacement: ParcelFileDescriptor? = null
            try {
                withContext(Dispatchers.IO) {
                    replacement = context.contentResolver.openFileDescriptor(accessUri, "r") ?: throw IOException()
                }
                descriptor?.close()
                descriptor = replacement
                replacement = null
            } catch (error: CancellationException) {
                throw error
            } catch (_: IOException) {
                fail(R.string.file_unavailable)
                return@launch
            } catch (_: RuntimeException) {
                fail(R.string.file_unavailable)
                return@launch
            } finally {
                replacement?.close()
            }
            ended = false
            seekIssuedFor = null
            needsInitialStart = true
            state = state.copy(ended = false, startup = PlaybackStartup.WaitingForPicture)
            active.setEventListener { event -> if (!closed) handleEvent(event) }
            layout?.let(::attachPlayerViews)
            playIfRequested()
        }
    }

    private fun restorePosition() {
        requestFrame(player ?: return, progress.pendingSeekMs ?: return)
    }

    private fun requestFrame(active: MediaPlayer, frameMs: Long) {
        if (!openingPaused && active.isSeekable && seekIssuedFor != frameMs) {
            if (active.setTime(beforeFileEnd(frameMs), progress.pendingFastSeek) >= 0) {
                seekIssuedFor = frameMs
                shownFrameMs = frameMs
            }
        }
    }

    /** 미리 읽어도 파일 끝에 닿지 않는 시각으로 당긴다. */
    private fun beforeFileEnd(frameMs: Long): Long {
        val lastMs = progress.durationMs - readAheadMs - END_MARGIN_MS
        return if (lastMs > 0) frameMs.coerceAtMost(lastMs) else frameMs
    }

    private fun handleEvent(event: MediaPlayer.Event) {
        val active = player ?: return
        when (event.type) {
            MediaPlayer.Event.ESAdded, MediaPlayer.Event.ESDeleted, MediaPlayer.Event.ESSelected -> subtitles.refresh()
            MediaPlayer.Event.Vout -> {
                // 재생 시작 알림은 영상 출력보다 먼저 온다. 글꼴 준비처럼 출력이 늦어지는 동안에도 화면은 검다.
                if (event.voutCount > 0) {
                    finishWaitingForPicture()
                    if (openingPaused) active.pause()
                }
                updateVideoAspect(active)
            }
            MediaPlayer.Event.Playing -> {
                subtitles.refresh()
                progress.updateDuration(active.length)
                state = state.copy(durationMs = progress.durationMs, seekable = active.isSeekable)
                // 새 입력을 열거나 끝난 뒤 다시 열어도 고른 속도를 유지한다.
                if (active.rate != rate) active.rate = rate
                updateVideoAspect(active)
                restorePosition()
                if (!visible || !wantsToPlay() || scrubbing) {
                    if (openingPaused && active.videoTracksCount > 0) {
                        handler.postDelayed(pauseWithoutVout, VOUT_WAIT_LIMIT_MS)
                    } else {
                        active.pause()
                    }
                    return
                }
                state = state.copy(playing = true, seekable = active.isSeekable)
                pausedSinceReattach = false
            }
            MediaPlayer.Event.Paused -> {
                // 멈춘 동안에는 조작이 보이므로 첫 장면을 기다린다는 표시를 거둔다.
                finishWaitingForPicture()
                progress.updateDuration(active.length)
                state = state.copy(playing = false, durationMs = progress.durationMs,
                    seekable = active.isSeekable)
                // 끌기 시작하며 멈춘 때다. 여기서 정확한 장면을 요청하면 [previewSyncFrame]이 먼저 요청한 장면이 취소된다.
                if (!(smoothSeeking && scrubbing)) restorePosition()
                if (openingPaused) {
                    handler.removeCallbacks(pauseWithoutVout)
                    handler.postDelayed(finishOpeningPaused, DECODER_SETTLE_MS)
                }
                playIfRequested()
            }
            MediaPlayer.Event.LengthChanged -> {
                progress.updateDuration(event.lengthChanged)
                state = state.copy(durationMs = progress.durationMs)
                restorePosition()
            }
            MediaPlayer.Event.SeekableChanged -> {
                state = state.copy(seekable = active.isSeekable)
                restorePosition()
            }
            MediaPlayer.Event.TimeChanged -> {
                // 영상 트랙이 없는 파일은 출력 화면이 생기지 않으므로 시간이 흐르면 시작한 것으로 본다.
                if (active.videoTracksCount == 0) finishWaitingForPicture()
                if (ended || scrubbing || !visible || !wantsToPlay()) return
                val now = SystemClock.elapsedRealtime()
                val elapsedMediaMs = seekClock.elapsedMediaMs(now)
                val position = if (progress.pendingFastSeek) {
                    // 목표에서 여러 초 떨어진 기준 화면에 도착할 수 있다. 이전에 대기열에 든 알림 대신 재생기의 현재 시각을 읽는다.
                    if (seekIssuedFor != progress.pendingSeekMs) return
                    active.time
                } else event.timeChanged
                if (progress.acceptTime(position, elapsedPlayingMs = elapsedMediaMs)) {
                    positionMs = progress.positionMs
                    if (state.durationMs != progress.durationMs) state = state.copy(durationMs = progress.durationMs)
                    if (now - lastSaveAtMs >= 2_000) {
                        save()
                        lastSaveAtMs = now
                    }
                }
            }
            MediaPlayer.Event.EndReached -> {
                cancelSyncLookup()
                finishWaitingForPicture()
                seekClock.reset()
                progress.finish()
                ended = true
                changePlayIntent(false)
                positionMs = 0
                state = state.copy(playing = false, ended = true)
                save()
                audio.abandonAudioFocusRequest(focusRequest)
            }
            MediaPlayer.Event.EncounteredError -> fail(R.string.playback_failed)
        }
    }

    private fun updateVideoAspect(active: MediaPlayer) {
        val track = active.currentVideoTrack ?: return
        if (track.width <= 0 || track.height <= 0) return
        val pixelAspect = if (track.sarNum > 0 && track.sarDen > 0) track.sarNum.toFloat() / track.sarDen else 1f
        val stored = track.width * pixelAspect / track.height
        // 방향 값 4~7은 90도 돌려 저장한 영상이라 화면에서는 가로와 세로가 바뀐다.
        val aspect = if (track.orientation >= IMedia.VideoTrack.Orientation.LeftTop) 1f / stored else stored
        if (state.videoAspect != aspect) state = state.copy(videoAspect = aspect)
    }

    private fun save() {
        val snapshot = progress.snapshot() ?: return
        repository.save(PlaybackRecord(uri.toString(), state.title, snapshot.positionMs,
            snapshot.durationMs, System.currentTimeMillis()), writeGeneration)
    }

    private fun fail(message: Int) {
        if (closed) return
        save()
        changePlayIntent(false)
        state = state.copy(startup = PlaybackStartup.Finished, playing = false, error = message)
        releasePlayer()
    }

    private fun releasePlayer() {
        replayScope.cancel()
        subtitles.close()
        syncFrames.close()
        endPreview()
        cancelDragHold()
        player?.let {
            it.setEventListener(null)
            it.stop()
            it.detachViews()
            it.release()
        }
        player = null
        lib?.release()
        lib = null
        descriptor?.close()
        descriptor = null
        audio.abandonAudioFocusRequest(focusRequest)
    }

    fun close() {
        if (closed) return
        closed = true
        save()
        releasePlayer()
        layout = null
        if (receiverRegistered) context.unregisterReceiver(noisyReceiver)
    }
}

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
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.videolan.libvlc.LibVLC
import org.videolan.libvlc.Media
import org.videolan.libvlc.MediaPlayer
import org.videolan.libvlc.interfaces.IMedia
import org.videolan.libvlc.interfaces.IVLCVout
import org.videolan.libvlc.util.VLCVideoLayout
import java.io.IOException

/**
 * 재생 중 가로로 끈 손을 이 시간 안에 떼면 재생을 멈추지 않고 손을 뗄 때 한 번만 이동한다.
 * 넘기면 일시정지하고 중간 장면을 보여 준다. 실제 휴대폰에서 재기 전의 임시값이며 근거는 docs/seek-player-strategies.md에 있다.
 */
private const val SHORT_DRAG_LIMIT_MS = 400L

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
    val positionMs: Long = 0,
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
    private var lib: LibVLC? = null
    private var player: MediaPlayer? = null
    internal val subtitles = SubtitleControls(context, uri, folder) { player }
    internal var subtitleSeekRevision by mutableLongStateOf(0L)
        private set

    internal fun subtitleTimeMs(): Long = progress.pendingSeekMs ?: player?.time?.takeIf { it >= 0 } ?: state.positionMs

    private val replayScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var descriptor: ParcelFileDescriptor? = null
    private var layout: VLCVideoLayout? = null
    private var progress = PlaybackProgress(0)
    private var visible = false
    private var closed = false
    private var needsInitialStart = true
    private val seekClock = SeekPlaybackClock(rate)
    private var ended = false
    private var lastSaveAtMs = 0L
    private var seekIssuedFor: Long? = null
    private var pausedNearEnd = false
    private val smoothSeeking = useSmoothSeeking(Build.MANUFACTURER, Build.MODEL)
    /** A16에서는 모든 영상을 CPU로 푼다. 다른 기기는 [open]에서 영상 형식을 보고 정한다. */
    private var decodeOnCpu = smoothSeeking
    private var tapLookup: Job? = null
    private val frameReader = Mutex()
    private var scrubbing = false
    private var previewScheduled = false
    private val handler = Handler(Looper.getMainLooper())
    private val previewSeek = Runnable {
        previewScheduled = false
        applySeek()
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
            state = state.copy(title = document.title, positionMs = progress.positionMs)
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
        attachPlayerViews(view)
        playIfRequested()
    }

    private fun attachPlayerViews(view: VLCVideoLayout) {
        val active = player ?: return
        // SurfaceView로 내보낸다. 영상이 앱 화면 그리기와 따로 합성되어 조작을 띄울 때 덜 끊긴다(QA-039, A16 실험 앱 체감과
        // 가상 기기 측정). 대신 화면이 가려지면 표면이 사라지므로 다시 보일 때 [reattachLostViews]로 연결한다.
        active.attachViews(view, null, true, false)
        // 끝난 영상을 다시 열 때도 출력 화면을 새로 붙이므로 고른 화면 모드를 함께 적용한다.
        active.videoScale = videoScale.vlcType
    }

    fun setVideoScale(scale: VideoScale) {
        videoScale = scale
        player?.videoScale = scale.vlcType
    }

    /**
     * SurfaceView의 표면은 홈이나 파일 선택기로 화면이 가려지면 사라지고, libVLC는 영상 출력 연결을 끊은 뒤 다시 잇지 않는다.
     * 다시 보일 때 끊긴 연결만 새로 붙인다. 붙어 있으면 그대로 두어 처음 열 때와 회전 때는 아무것도 하지 않는다.
     *
     * 다시 붙이면 libVLC가 껐던 영상 트랙을 켜는데, 디코더가 기준 화면이 아닌 곳부터 받아 다음 기준 화면까지
     * 검거나 깨진 장면이 남는다(가상 기기에서 약 5초). 표면이 준비되면 지금 위치로 정확히 다시 이동해
     * 디코더가 기준 화면부터 읽게 한다. libVLC가 알려 준 현재 시각이나 대기 중인 이동 목표로 가므로 이어보기 위치는 바뀌지 않는다.
     */
    private fun reattachLostViews() {
        val active = player ?: return
        val view = layout ?: return
        if (active.vlcVout.areViewsAttached()) return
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
            reattachLostViews()
            playIfRequested()
        } else {
            tapLookup?.cancel()
            seekClock.pause(SystemClock.elapsedRealtime())
            handler.removeCallbacks(previewSeek)
            previewScheduled = false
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
        tapLookup?.cancel()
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
            // 멈춘 화면을 복원할 때도 start-paused 입력을 열어 첫 장면과 길이를 준비한다.
            setMedia(active)
            needsInitialStart = false
        }
        if (wantsToPlay()) {
            pausedNearEnd = false
            seekClock.start(SystemClock.elapsedRealtime())
        }
        if (ended) {
            restartMedia(active)
        } else {
            restorePosition()
            active.play()
        }
    }

    fun seekFromBar(positionMs: Long, tapped: Boolean) {
        if (!smoothSeeking || !tapped || !state.playing || !wantsToPlay() || scrubbing) {
            previewSeek(positionMs)
            return
        }
        tapLookup?.cancel()
        val start = currentPositionMs()
        tapLookup = replayScope.launch {
            // 연속으로 눌러도 파일은 한 번에 하나만 열고, 마지막 입력의 결과만 적용한다.
            val frames = frameReader.withLock {
                withContext(Dispatchers.IO) {
                    readSyncFrames(context.contentResolver, accessUri, positionMs)
                }
            }
            if (closed || !visible || !state.playing || !wantsToPlay() || scrubbing ||
                heldDragTargetMs != null || state.error != null || !state.seekable
            ) return@launch
            val now = currentPositionMs()
            val target = chooseSyncFrame(start, now, positionMs, state.durationMs, frames)
            // 기준 장면을 이미 골랐으므로 재생기가 더 앞의 장면을 다시 고르지 않게 한다.
            if (target != now) seekOnce(target, fast = false)
        }
    }

    private fun currentPositionMs(): Long = player?.time?.takeIf { it >= 0 } ?: state.positionMs

    fun previewSeek(positionMs: Long) {
        tapLookup?.cancel()
        if (!state.seekable || closed || state.error != null) return
        if (!scrubbing) {
            scrubbing = true
            player?.pause()
            state = state.copy(playing = false)
        }
        selectPosition(positionMs)
        // 빠른 드래그는 최신 위치로 합치되, 손을 놓을 때는 마지막 위치를 바로 적용한다.
        if (!previewScheduled) {
            previewScheduled = true
            handler.postDelayed(previewSeek, 100)
        }
    }

    /** 영상 위 가로 끌기를 시작한다. 재생 중이면 짧은 끌기로 보고 원래 영상을 계속 재생한다. */
    fun startDragSeek(positionMs: Long) {
        tapLookup?.cancel()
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
        handler.removeCallbacks(previewSeek)
        previewScheduled = false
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
        state = state.copy(positionMs = progress.positionMs)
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

    // 60초 시험 영상에서 59초와 끝으로 이동한 뒤에 재현됐다. 영상마다 경계가 같다고 볼 수는 없다.
    private fun inLastSecond(positionMs: Long): Boolean =
        positionMs > 0 && progress.durationMs > 0 && progress.durationMs - positionMs <= 1_000

    private fun applySeek() {
        if (closed || !visible || progress.pendingSeekMs == null) return
        val active = player ?: return
        // 일시정지한 채 끝에 도달한 뒤에는 위치를 바꿔도 마지막 화면이 남을 수 있다.
        // 마지막 1초 안에서 계속 끄는 동안은 다시 열지 않고, 벗어날 때 한 번만 복구한다.
        val leavingEnd = pausedNearEnd && !wantsToPlay() && !inLastSecond(progress.positionMs)
        if (ended || leavingEnd) {
            restartMedia(active)
        } else {
            restorePosition()
        }
    }

    private fun setMedia(active: MediaPlayer) {
        val media = Media(checkNotNull(lib), checkNotNull(descriptor).fileDescriptor)
        try {
            media.setHWDecoderEnabled(!decodeOnCpu, false)
            // 시스템 파일 선택기가 연 기본 저장소 영상은 위치 이동 후 미리 읽는 분량을 줄인다.
            if (accessUri.authority == "com.android.externalstorage.documents" &&
                DocumentsContract.isDocumentUri(context, accessUri) &&
                DocumentsContract.getDocumentId(accessUri).startsWith("primary:")) {
                media.addOption(":file-caching=100")
            }
            // MKV의 내장 자막 형식은 전용 demux가 읽는다. MP4의 탐색에는 avformat을 유지한다.
            media.addOption(":demux=mkv,avformat,any")
            media.addOption(":start-time=${progress.positionMs / 1000.0}")
            if (!wantsToPlay() || scrubbing) media.addOption(":start-paused")
            active.media = media
        } finally {
            media.release()
        }
        // 끝난 영상을 다시 열 때도 영상 출력을 새로 만드므로 첫 장면을 다시 기다린다.
        state = state.copy(startup = PlaybackStartup.WaitingForPicture)
    }

    private fun finishWaitingForPicture() {
        if (state.startup == PlaybackStartup.WaitingForPicture) state = state.copy(startup = PlaybackStartup.Finished)
    }

    private fun restartMedia(active: MediaPlayer) {
        pausedNearEnd = false
        // 종료된 입력과 출력 화면을 다시 연결하되 사용자가 고른 위치는 유지한다.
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
        setMedia(active)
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
        val target = progress.pendingSeekMs ?: return
        val active = player ?: return
        if (active.isSeekable && seekIssuedFor != target) {
            if (active.setTime(target, progress.pendingFastSeek) >= 0) {
                seekIssuedFor = target
                pausedNearEnd = !wantsToPlay() && inLastSecond(target)
            }
        }
    }

    private fun handleEvent(event: MediaPlayer.Event) {
        val active = player ?: return
        when (event.type) {
            MediaPlayer.Event.ESAdded, MediaPlayer.Event.ESDeleted, MediaPlayer.Event.ESSelected -> subtitles.refresh()
            MediaPlayer.Event.Vout -> {
                // 재생 시작 알림은 영상 출력보다 먼저 온다. 글꼴 준비처럼 출력이 늦어지는 동안에도 화면은 검다.
                if (event.voutCount > 0) finishWaitingForPicture()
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
                    active.pause()
                    return
                }
                state = state.copy(playing = true, seekable = active.isSeekable)
            }
            MediaPlayer.Event.Paused -> {
                // 멈춘 동안에는 조작이 보이므로 첫 장면을 기다린다는 표시를 거둔다.
                finishWaitingForPicture()
                progress.updateDuration(active.length)
                state = state.copy(playing = false, durationMs = progress.durationMs,
                    seekable = active.isSeekable)
                restorePosition()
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
                    state = state.copy(positionMs = progress.positionMs, durationMs = progress.durationMs)
                    if (now - lastSaveAtMs >= 2_000) {
                        save()
                        lastSaveAtMs = now
                    }
                }
            }
            MediaPlayer.Event.EndReached -> {
                tapLookup?.cancel()
                finishWaitingForPicture()
                seekClock.reset()
                progress.finish()
                ended = true
                changePlayIntent(false)
                state = state.copy(playing = false, positionMs = 0, ended = true)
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
        handler.removeCallbacks(previewSeek)
        previewScheduled = false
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

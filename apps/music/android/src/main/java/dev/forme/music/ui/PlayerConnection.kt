package dev.forme.music.ui

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.SessionError
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import dev.forme.music.data.Track
import dev.forme.music.playback.PlaybackService
import dev.forme.music.playback.clearForUndo
import dev.forme.music.playback.toMediaItem
import dev.forme.music.playback.forNextPlayback
import dev.forme.music.playback.forShuffledPlayback
import dev.forme.music.playback.removeForUndo
import dev.forme.music.playback.restore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class QueueEntry(val uri: String, val name: String)

/** 화면이 그리는 재생 상태. 재생 위치는 자주 바뀌어 여기 두지 않고 [PlayerConnection.positionMs]로 읽는다. */
data class PlayerUiState(
    val queue: List<QueueEntry> = emptyList(),
    val currentIndex: Int = -1,
    val isPlaying: Boolean = false,
    val durationMs: Long = 0,
    val shuffle: Boolean = false,
    val repeatMode: Int = Player.REPEAT_MODE_OFF,
    val tagTitle: String? = null,
    val artwork: Bitmap? = null,
    /** 지금 곡 다음에 실제로 나올 곡의 [queue] 위치. 셔플이 켜져 있으면 섞인 순서이고, 반복은 따지지 않는다. */
    val upNext: List<Int> = emptyList(),
    /** 재생 위치가 건너뛴 횟수. 값이 바뀌면 화면이 [PlayerConnection.positionMs]를 바로 다시 읽는다. */
    val positionJumps: Int = 0,
) {
    val current: QueueEntry? get() = queue.getOrNull(currentIndex)
}

/**
 * 재생 서비스의 세션에 붙는 MediaController를 감싼다. 화면이 보이는 동안만 연결한다.
 * 연결 전에 받은 명령은 버리지 않고 연결되면 실행한다.
 */
class PlayerConnection(
    private val context: Context,
    private val onNotice: (Notice) -> Unit,
    private val onRestored: (RestoredRow) -> Unit,
) {
    private val _state = MutableStateFlow(PlayerUiState())
    val state: StateFlow<PlayerUiState> = _state.asStateFlow()

    private var future: ListenableFuture<MediaController>? = null
    private var controller: MediaController? = null
    private val pending = mutableListOf<(MediaController) -> Unit>()
    private var artworkSource: ByteArray? = null
    private var positionJumps = 0

    @OptIn(UnstableApi::class)
    fun connect() {
        if (future != null) return
        val token = SessionToken(context, ComponentName(context, PlaybackService::class.java))
        val request = MediaController.Builder(context, token)
            .setListener(
                object : MediaController.Listener {
                    override fun onError(controller: MediaController, sessionError: SessionError) {
                        onNotice(Notice(sessionError.message))
                    }
                },
            )
            .buildAsync()
        future = request
        request.addListener({
            // 연결을 끊은 뒤 늦게 끝난 요청은 쓰지 않는다.
            if (future !== request) return@addListener
            val connected = runCatching { request.get() }.getOrNull() ?: return@addListener
            controller = connected
            connected.addListener(Events())
            refresh(connected)
            pending.forEach { it(connected) }
            pending.clear()
        }, ContextCompat.getMainExecutor(context))
    }

    fun release() {
        future?.let(MediaController::releaseFuture)
        future = null
        controller = null
        pending.clear()
    }

    fun positionMs(): Long = controller?.currentPosition ?: 0

    /** [tracks]를 대기열로 바꾸고 [startIndex]의 곡부터 재생한다. */
    fun play(tracks: List<Track>, startIndex: Int, shuffle: Boolean = false) = send {
        if (tracks.isEmpty()) return@send
        val items = tracks.map(Track::toMediaItem).toMutableList()
        if (shuffle) {
            items[0] = items.first().forShuffledPlayback()
            it.setMediaItems(items, 0, 0)
        } else {
            it.shuffleModeEnabled = false
            it.setMediaItems(items, startIndex.coerceAtLeast(0), 0)
            it.prepare()
            it.play()
        }
    }

    fun playNext(track: Track) = playNext(listOf(track))

    fun addToQueue(track: Track) = addToQueue(listOf(track))

    /** [tracks]를 지금 곡 바로 뒤에 그 순서대로 넣는다. */
    fun playNext(tracks: List<Track>) = send {
        if (tracks.isEmpty()) return@send
        val wasEmpty = it.mediaItemCount == 0
        it.addMediaItems(tracks.map { track -> track.toMediaItem().forNextPlayback() })
        // 빈 대기열에는 다음 자리가 없어 대기열에 추가한 것과 같다.
        val done = when {
            wasEmpty -> addedText(tracks.size)
            tracks.size == 1 -> "바로 다음에 재생합니다."
            else -> "${tracks.size}곡을 바로 다음에 재생합니다."
        }
        onNotice(resultWithUpNext(done, it))
    }

    fun addToQueue(tracks: List<Track>) = send {
        if (tracks.isEmpty()) return@send
        val wasEmpty = it.mediaItemCount == 0
        it.addMediaItems(tracks.map(Track::toMediaItem))
        if (wasEmpty) it.prepare()
        onNotice(resultWithUpNext(addedText(tracks.size), it))
    }

    private fun addedText(count: Int) = if (count == 1) "대기열에 추가했습니다." else "대기열에 ${count}곡을 추가했습니다."

    private fun resultWithUpNext(text: String, player: Player): Notice {
        val upNext = upNextOf(player).size
        return Notice(if (upNext > 0) "$text 다음 곡 $upNext" else text, isResult = true)
    }

    fun togglePlay() = send {
        if (it.isPlaying) {
            it.pause()
        } else {
            if (it.playbackState == Player.STATE_IDLE) it.prepare()
            if (it.playbackState == Player.STATE_ENDED) it.seekToDefaultPosition()
            it.play()
        }
    }

    fun next() = send { it.seekToNext() }
    fun previous() = send { it.seekToPrevious() }
    fun seekTo(positionMs: Long) = send { it.seekTo(positionMs) }
    fun jumpTo(index: Int) = send {
        it.seekToDefaultPosition(index)
        it.play()
    }
    fun toggleShuffle() = send { it.shuffleModeEnabled = !it.shuffleModeEnabled }
    fun cycleRepeat() = send {
        it.repeatMode = when (it.repeatMode) {
            Player.REPEAT_MODE_OFF -> Player.REPEAT_MODE_ALL
            Player.REPEAT_MODE_ALL -> Player.REPEAT_MODE_ONE
            else -> Player.REPEAT_MODE_OFF
        }
    }
    fun move(from: Int, to: Int) = send { if (to in 0 until it.mediaItemCount) it.moveMediaItem(from, to) }

    fun remove(index: Int) = send {
        val removed = it.removeForUndo(index) ?: return@send
        onNotice(
            Notice("대기열에서 뺐습니다.", isResult = true) {
                send { player ->
                    if (player.restore(removed)) onRestored(RestoredRow(removed.index, removed.uri)) else onNotice(queueChanged)
                }
            },
        )
    }

    /** 지금 곡까지 모두 지운다. */
    fun clearQueue() = send {
        val cleared = it.clearForUndo() ?: return@send
        onNotice(
            Notice("대기열의 ${cleared.size}곡을 지웠습니다.", isResult = true) {
                send { player -> if (!player.restore(cleared)) onNotice(queueChanged) }
            },
        )
    }

    private val queueChanged = Notice("그 사이 대기열이 바뀌어 되돌리지 못했습니다.")

    private fun send(command: (MediaController) -> Unit) {
        val connected = controller
        if (connected != null) command(connected) else pending += command
    }

    private fun refresh(player: Player) {
        val metadata = player.mediaMetadata
        val artworkData = metadata.artworkData
        val artwork = if (artworkData === artworkSource) {
            _state.value.artwork
        } else {
            artworkSource = artworkData
            artworkData?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
        }
        _state.update {
            PlayerUiState(
                queue = (0 until player.mediaItemCount).map { index -> entryOf(player.getMediaItemAt(index)) },
                currentIndex = if (player.mediaItemCount == 0) -1 else player.currentMediaItemIndex,
                isPlaying = player.isPlaying,
                durationMs = player.duration.coerceAtLeast(0),
                shuffle = player.shuffleModeEnabled,
                repeatMode = player.repeatMode,
                tagTitle = player.currentMediaItem?.mediaMetadata?.subtitle?.toString(),
                artwork = artwork,
                upNext = upNextOf(player),
                positionJumps = positionJumps,
            )
        }
    }

    private fun upNextOf(player: Player): List<Int> {
        val timeline = player.currentTimeline
        if (timeline.isEmpty) return emptyList()
        val order = mutableListOf<Int>()
        var index = timeline.getNextWindowIndex(player.currentMediaItemIndex, Player.REPEAT_MODE_OFF, player.shuffleModeEnabled)
        while (index != C.INDEX_UNSET && order.size < timeline.windowCount) {
            order += index
            index = timeline.getNextWindowIndex(index, Player.REPEAT_MODE_OFF, player.shuffleModeEnabled)
        }
        return order
    }

    private fun entryOf(item: MediaItem) = QueueEntry(item.mediaId, item.mediaMetadata.title?.toString() ?: item.mediaId)

    private inner class Events : Player.Listener {
        override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
            positionJumps += 1
        }

        override fun onEvents(player: Player, events: Player.Events) = refresh(player)
    }
}

package dev.forme.music.playback

import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.ForwardingSimpleBasePlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ShuffleOrder
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlin.random.Random

private const val PLAY_NEXT = "dev.forme.music.PLAY_NEXT"
private const val START_SHUFFLED = "dev.forme.music.START_SHUFFLED"

private fun MediaItem.withPlaybackRequest(key: String): MediaItem {
    val extras = Bundle(requestMetadata.extras ?: Bundle.EMPTY).apply { putBoolean(key, true) }
    val request = requestMetadata.buildUpon().setExtras(extras).build()
    return buildUpon().setRequestMetadata(request).build()
}

fun MediaItem.forNextPlayback(): MediaItem = withPlaybackRequest(PLAY_NEXT)

fun MediaItem.forShuffledPlayback(): MediaItem = withPlaybackRequest(START_SHUFFLED)

/** 대기열에서 꺼낸 곡에는 처음 넣을 때의 요청이 남아 있다. 그대로 다시 넣으면 새로 섞이거나 지금 곡 뒤로 들어간다. */
internal fun MediaItem.withoutPlaybackRequest(): MediaItem =
    buildUpon().setRequestMetadata(MediaItem.RequestMetadata.EMPTY).build()

/** 셔플을 끌 때도 재생 위치와 남은 순서가 유지되도록, 섞은 순서를 대기열 자체에 담는다. */
@OptIn(UnstableApi::class)
internal class QueuePlayer(private val engine: ExoPlayer, private val random: Random = Random.Default) : ForwardingSimpleBasePlayer(engine) {
    init {
        engine.setShuffleOrder(ShuffleOrder.UnshuffledShuffleOrder(engine.mediaItemCount))
    }

    override fun handleSetMediaItems(mediaItems: List<MediaItem>, startIndex: Int, startPositionMs: Long): ListenableFuture<*> {
        if (mediaItems.firstOrNull()?.requestMetadata?.extras?.getBoolean(START_SHUFFLED) != true) {
            return super.handleSetMediaItems(mediaItems, startIndex, startPositionMs)
        }
        startShuffled(mediaItems)
        return Futures.immediateVoidFuture()
    }

    override fun handleSetShuffleModeEnabled(shuffleModeEnabled: Boolean): ListenableFuture<*> {
        if (shuffleModeEnabled && !engine.shuffleModeEnabled && engine.mediaItemCount > 0) {
            startShuffled((0 until engine.mediaItemCount).map(engine::getMediaItemAt))
        } else {
            engine.shuffleModeEnabled = shuffleModeEnabled
        }
        return Futures.immediateVoidFuture()
    }

    private fun startShuffled(items: List<MediaItem>) {
        engine.setMediaItems(items.shuffled(random), 0, 0L)
        engine.shuffleModeEnabled = true
        engine.prepare()
        engine.play()
    }

    override fun handleAddMediaItems(index: Int, mediaItems: List<MediaItem>): ListenableFuture<*> {
        if (mediaItems.firstOrNull()?.requestMetadata?.extras?.getBoolean(PLAY_NEXT) != true) {
            return super.handleAddMediaItems(index, mediaItems)
        }
        val empty = engine.mediaItemCount == 0
        engine.addMediaItems(if (empty) 0 else engine.currentMediaItemIndex + 1, mediaItems)
        if (empty) engine.prepare()
        return Futures.immediateVoidFuture()
    }
}

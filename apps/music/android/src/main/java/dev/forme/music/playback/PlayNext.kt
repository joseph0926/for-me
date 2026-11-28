package dev.forme.music.playback

import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.ForwardingSimpleBasePlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ShuffleOrder
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlin.random.Random

private const val PLAY_NEXT = "dev.forme.music.PLAY_NEXT"

fun MediaItem.forNextPlayback(): MediaItem = buildUpon()
    .setRequestMetadata(MediaItem.RequestMetadata.Builder().setExtras(Bundle().apply { putBoolean(PLAY_NEXT, true) }).build())
    .build()

internal fun Timeline.shuffleIndices(): List<Int> = buildList(windowCount) {
    var index = getFirstWindowIndex(true)
    while (index != C.INDEX_UNSET) {
        add(index)
        index = getNextWindowIndex(index, Player.REPEAT_MODE_OFF, true)
    }
}

@OptIn(UnstableApi::class)
internal fun ExoPlayer.applyShuffleIndices(indices: List<Int>) {
    setShuffleOrder(ShuffleOrder.DefaultShuffleOrder(indices.toIntArray(), Random.nextLong()))
}

/** 화면에서 명령을 보낸 뒤에도 곡은 넘어갈 수 있어 서비스가 삽입 시점의 현재 곡을 기준으로 삼는다. */
@OptIn(UnstableApi::class)
internal class QueuePlayer(private val engine: ExoPlayer) : ForwardingSimpleBasePlayer(engine) {
    override fun handleAddMediaItems(index: Int, mediaItems: List<MediaItem>): ListenableFuture<*> {
        if (mediaItems.firstOrNull()?.requestMetadata?.extras?.getBoolean(PLAY_NEXT) != true) {
            return super.handleAddMediaItems(index, mediaItems)
        }
        val empty = engine.mediaItemCount == 0
        val current = engine.currentMediaItemIndex
        val insertAt = if (empty) 0 else current + 1
        val order = if (engine.shuffleModeEnabled) engine.currentTimeline.shuffleIndices() else null
        engine.addMediaItems(insertAt, mediaItems)
        if (order != null) {
            val next = buildList {
                if (empty) addAll(mediaItems.indices)
                for (old in order) {
                    add(if (old < insertAt) old else old + mediaItems.size)
                    if (old == current) addAll(insertAt until insertAt + mediaItems.size)
                }
            }
            engine.applyShuffleIndices(next)
        }
        if (empty) engine.prepare()
        return Futures.immediateVoidFuture()
    }
}

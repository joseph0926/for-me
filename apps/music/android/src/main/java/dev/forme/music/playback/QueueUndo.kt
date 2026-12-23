package dev.forme.music.playback

import androidx.media3.common.MediaItem
import androidx.media3.common.Player

/** 대기열에서 뺀 곡 하나와 뺀 자리. [remaining]은 뺀 직후의 곡 순서로, 그 사이 대기열이 바뀌었는지 가린다. */
class RemovedQueueItem internal constructor(
    internal val item: MediaItem,
    val index: Int,
    internal val remaining: List<String>,
) {
    val uri: String get() = item.mediaId
}

/** 한꺼번에 지운 대기열과 지우기 직전의 재생 상태. */
class ClearedQueue internal constructor(
    internal val items: List<MediaItem>,
    internal val currentIndex: Int,
    internal val positionMs: Long,
    internal val playWhenReady: Boolean,
) {
    val size: Int get() = items.size
}

fun Player.removeForUndo(index: Int): RemovedQueueItem? {
    if (index !in 0 until mediaItemCount) return null
    val item = getMediaItemAt(index)
    removeMediaItem(index)
    return RemovedQueueItem(item.withoutPlaybackRequest(), index, queuedIds())
}

fun Player.clearForUndo(): ClearedQueue? {
    if (mediaItemCount == 0) return null
    val cleared = ClearedQueue(
        items = queuedItems().map { it.withoutPlaybackRequest() },
        currentIndex = currentMediaItemIndex,
        positionMs = currentPosition,
        playWhenReady = playWhenReady,
    )
    clearMediaItems()
    return cleared
}

/** 뺀 자리에 다시 넣는다. 그 사이 대기열이 바뀌었으면 자리를 알 수 없으므로 넣지 않고 false를 돌려준다. */
fun Player.restore(removed: RemovedQueueItem): Boolean {
    if (queuedIds() != removed.remaining) return false
    addMediaItem(removed.index, removed.item)
    return true
}

/** 지우기 직전의 순서, 곡과 위치로 되돌린다. 그 사이 다른 곡을 담았으면 덮어쓰지 않고 false를 돌려준다. */
fun Player.restore(cleared: ClearedQueue): Boolean {
    if (mediaItemCount > 0) return false
    setMediaItems(cleared.items, cleared.currentIndex, cleared.positionMs)
    prepare()
    playWhenReady = cleared.playWhenReady
    return true
}

private fun Player.queuedItems() = (0 until mediaItemCount).map(::getMediaItemAt)

private fun Player.queuedIds() = queuedItems().map { it.mediaId }

package dev.forme.music.ui

import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.lazy.LazyListItemInfo
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput

/**
 * 손잡이를 잡고 끌어 줄 순서를 바꾼다. 끄는 동안에는 화면의 순서만 바꾸고, 손을 떼면 [onMove]로 처음 위치와 놓은 위치를 한 번 알린다.
 * 끄는 줄이 목록의 위나 아래로 넘어가면 목록이 따라 움직여 화면 밖 자리까지 옮길 수 있다.
 * 재생 목록과 대기열은 저장이나 재생기 응답을 거쳐 순서가 돌아오므로, 끄는 도중마다 저장하지 않는다.
 *
 * 줄의 key는 [keys]와 같아야 한다. 같은 곡이 두 번 들어 있을 수 있어 key는 곡 주소가 아니라 [occurrenceKeys]로 만든다.
 */
@Stable
class ReorderState(private val listState: LazyListState) {
    var draggingKey by mutableStateOf<String?>(null)
        private set
    private var dragOffset by mutableFloatStateOf(0f)

    /** 끄는 줄을 제자리에서 옮겨 그릴 거리. 손가락이 목록 밖으로 나가도 줄은 목록 끝에 남아 보인다. */
    val drawnOffset: Float
        get() {
            val layout = listState.layoutInfo
            val row = layout.visibleItemsInfo.firstOrNull { it.key == draggingKey } ?: return dragOffset
            val highest = (layout.viewportStartOffset - row.offset).toFloat()
            val lowest = (layout.viewportEndOffset - row.size - row.offset).toFloat()
            return if (highest < lowest) dragOffset.coerceIn(highest, lowest) else dragOffset
        }

    private var order by mutableStateOf<List<String>>(emptyList())
    private var startIndex = -1

    fun shown(source: List<String>): List<String> = if (draggingKey == null) source else order

    internal fun start(key: String, source: List<String>) {
        order = source
        startIndex = source.indexOf(key)
        draggingKey = key
        dragOffset = 0f
    }

    internal fun drag(deltaY: Float) {
        val key = draggingKey ?: return
        dragOffset += deltaY
        moveUnderFinger(key)
    }

    private fun moveUnderFinger(key: String) {
        val rows = laidOutRows() ?: return
        val current = rows.firstOrNull { it.key == key } ?: return
        val center = current.offset + dragOffset + current.size / 2f
        // 손가락이 옮길 수 있는 줄을 벗어나면 보이는 줄 가운데 가장 가까운 끝으로 옮긴다.
        val target = when {
            center < rows.first().offset -> rows.first()
            center > rows.last().offset + rows.last().size -> rows.last()
            else -> rows.firstOrNull { center > it.offset && center < it.offset + it.size }
        }
        if (target == null || target.key == key) return
        // 목록은 맨 위에 보이는 줄의 key를 따라 움직인다. 그 줄이 자리를 바꿀 때 화면이 함께 튀지 않게 지금 위치를 지킨다.
        val firstVisible = listState.firstVisibleItemIndex
        if (current.index == firstVisible || target.index == firstVisible) {
            listState.requestScrollToItem(firstVisible, listState.firstVisibleItemScrollOffset)
        }
        order = order.toMutableList().apply { add(indexOf(target.key), removeAt(indexOf(key))) }
        // 끄는 줄이 목표 자리로 옮겨 그려지므로 그만큼 손가락 아래 위치를 되돌린다.
        dragOffset -= (target.offset - current.offset)
    }

    /** 화면에 보이는 옮길 수 있는 줄. 바꾼 순서가 아직 배치되지 않았으면 위치를 믿을 수 없어 null을 돌려준다. */
    private fun laidOutRows(): List<LazyListItemInfo>? {
        val movable = order.toHashSet<Any>()
        val rows = listState.layoutInfo.visibleItemsInfo.filter { it.key in movable }
        if (rows.isEmpty()) return null
        val start = order.indexOf(rows.first().key)
        return rows.takeIf { it.indices.all { i -> order.getOrNull(start + i) == rows[i].key } }
    }

    /** 끄는 동안 매 프레임 불러, 줄이 목록 밖으로 넘어간 만큼 목록을 움직인다. */
    internal suspend fun followEdge() {
        var previousNanos = withFrameNanos { it }
        while (true) {
            val nanos = withFrameNanos { it }
            val seconds = (nanos - previousNanos) / 1e9f
            previousNanos = nanos
            val key = draggingKey ?: return
            val speed = edgeSpeed(key)
            if (speed == 0f) continue
            dragOffset += listState.scrollBy(speed * seconds)
            moveUnderFinger(key)
        }
    }

    /** 목록이 움직일 속도(초당 픽셀). 아래로 내려갈 때 양수이고, 맨 앞이나 맨 뒤 자리가 다 보이면 멈춘다. */
    private fun edgeSpeed(key: String): Float {
        val layout = listState.layoutInfo
        val row = layout.visibleItemsInfo.firstOrNull { it.key == key } ?: return 0f
        val top = row.offset + dragOffset
        val above = layout.viewportStartOffset - top
        val below = top + row.size - layout.viewportEndOffset
        val beyond = when {
            below > 0 && (order.last() != key || row.offset + row.size > layout.viewportEndOffset) -> below
            above > 0 && (order.first() != key || row.offset < layout.viewportStartOffset) -> -above
            else -> 0f
        }
        return (beyond / row.size).coerceIn(-1f, 1f) * row.size * EDGE_ROWS_PER_SECOND
    }

    internal fun end(onMove: (from: Int, to: Int) -> Unit) {
        val key = draggingKey ?: return
        val to = order.indexOf(key)
        if (startIndex >= 0 && to >= 0 && to != startIndex) {
            onMove(startIndex, to)
        }
        cancel()
    }

    internal fun cancel() {
        draggingKey = null
        dragOffset = 0f
    }

    private companion object {
        /** 줄 하나가 통째로 밖으로 나갔을 때 목록이 움직이는 빠르기. */
        const val EDGE_ROWS_PER_SECOND = 10f
    }
}

@Composable
fun rememberReorderState(listState: LazyListState, keys: List<String>): ReorderState {
    val state = remember(listState, keys) { ReorderState(listState) }
    LaunchedEffect(state, state.draggingKey) {
        if (state.draggingKey != null) state.followEdge()
    }
    return state
}

/** 끌기 손잡이에 붙인다. [source]는 지금 저장된 순서의 key 목록이다. */
@Composable
fun Modifier.reorderHandle(
    state: ReorderState,
    key: String,
    source: List<String>,
    onMove: (from: Int, to: Int) -> Unit,
): Modifier {
    val latestSource by rememberUpdatedState(source)
    val latestOnMove by rememberUpdatedState(onMove)
    return pointerInput(state, key) {
        detectDragGestures(
            onDragStart = { state.start(key, latestSource) },
            onDrag = { change, amount ->
                change.consume()
                state.drag(amount.y)
            },
            onDragEnd = { state.end(latestOnMove) },
            onDragCancel = state::cancel,
        )
    }
}

/** 같은 곡이 여러 번 들어 있어도 줄마다 다른 key가 되도록 "주소#몇 번째"로 만든다. */
fun occurrenceKeys(uris: List<String>): List<String> {
    val seen = HashMap<String, Int>()
    return uris.map { uri ->
        val count = seen.getOrDefault(uri, 0)
        seen[uri] = count + 1
        "$uri#$count"
    }
}

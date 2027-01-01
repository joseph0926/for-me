package dev.forme.video.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import dev.forme.video.R
import dev.forme.video.player.ClipRange
import dev.forme.video.player.SceneFrames
import kotlinx.coroutines.flow.collectLatest
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt

internal enum class ClipEdge { Start, End }

/** 손잡이를 끌거나 눌러 [edge]를 [targetMs]로 옮긴다. [finished]는 손을 뗐다는 뜻이다. */
internal data class EdgeMove(val clipId: Int, val edge: ClipEdge, val targetMs: Long, val finished: Boolean)

internal val STRIP_HEIGHT = 48.dp
private val HANDLE_WIDTH = 14.dp
private val HANDLE_REACH = 34.dp

/** 1초가 차지하는 폭(dp). 긴 영상에서도 손잡이를 0.2초 안쪽으로 맞출 수 있고, 짧은 영상은 띠를 채운다. */
internal fun stripDpPerSecond(durationMs: Long): Float = (320_000f / durationMs.coerceAtLeast(1)).coerceIn(6f, 48f)

/** 띠의 가운데가 [centerMs]일 때 시각과 가로 위치를 서로 바꾼다. */
internal data class StripScale(val centerMs: Float, val pxPerMs: Float, val widthPx: Float) {
    fun xOf(ms: Long): Float = widthPx / 2 + (ms - centerMs) * pxPerMs
    fun msAt(x: Float): Long = (centerMs + (x - widthPx / 2) / pxPerMs).roundToInt().toLong()
}

/** [x]에서 잡은 손잡이. 손잡이는 구간 바깥쪽에 있어 바깥으로 [reach], 안쪽으로 그 절반까지 잡힌다. 짧은 구간에서는 가까운 쪽이다. */
internal fun grabbedEdge(x: Float, startX: Float, endX: Float, reach: Float): ClipEdge? {
    val onStart = x in startX - reach..startX + reach / 2
    val onEnd = x in endX - reach / 2..endX + reach
    return when {
        onStart && onEnd -> if (x < (startX + endX) / 2) ClipEdge.Start else ClipEdge.End
        onStart -> ClipEdge.Start
        onEnd -> ClipEdge.End
        else -> null
    }
}

/** 겹치거나 맞닿은 구간을 합쳐 밝게 둘 자리를 앞에서부터 돌려준다. */
internal fun keptRanges(ranges: List<ClipRange>): List<ClipRange> =
    ranges.sortedBy { it.startMs }.fold(emptyList()) { merged, next ->
        val last = merged.lastOrNull()
        if (last == null || next.startMs > last.endMs) merged + next
        else merged.dropLast(1) + ClipRange(last.startMs, maxOf(last.endMs, next.endMs))
    }

private class EdgeDrag(val clipId: Int, val edge: ClipEdge, val originalMs: Long, val grabOffsetPx: Float, fingerX: Float) {
    var fingerX by mutableFloatStateOf(fingerX)
}

/**
 * 재생 위치를 가운데 두고 장면 그림이 이어지는 띠. 빈 곳을 끌면 위치를 옮기고, 고른 구간의 양 끝 손잡이를 끌면 그 끝을 옮긴다.
 * 끄는 동안에는 띠를 멈춰 두고, 손이 띠의 끝에 닿으면 그쪽으로 이어서 넘긴다.
 */
@Composable
internal fun FilmStrip(
    frames: SceneFrames, tileAspect: Float, durationMs: Long, positionMs: () -> Long, draft: ClipDraft,
    moveEdge: (EdgeMove) -> Unit, scrub: (positionMs: Long) -> Unit, finishScrub: () -> Unit, modifier: Modifier,
) {
    val density = LocalDensity.current
    val pxPerMs = with(density) { stripDpPerSecond(durationMs).dp.toPx() } / 1000
    val tileWidthPx = with(density) { STRIP_HEIGHT.toPx() } * tileAspect
    val tileMs = (tileWidthPx / pxPerMs).roundToInt().coerceAtLeast(1).toLong()
    var widthPx by remember { mutableIntStateOf(0) }
    val position by rememberUpdatedState(positionMs)
    var drag by remember { mutableStateOf<EdgeDrag?>(null) }
    // 손잡이를 끄는 동안 멈춰 둔 가운데. 놓으면 재생 위치로 부드럽게 돌아간다.
    var heldCenterMs by remember { mutableStateOf<Float?>(null) }
    val settle = remember { Animatable(0f) }
    val scale = {
        val live = position().toFloat()
        val center = heldCenterMs?.let { it + (live - it) * settle.value } ?: live
        StripScale(center, pxPerMs, widthPx.toFloat())
    }
    val latestScale by rememberUpdatedState(scale)
    val latestMoveEdge by rememberUpdatedState(moveEdge)
    val latestScrub by rememberUpdatedState(scrub)
    val latestFinishScrub by rememberUpdatedState(finishScrub)
    val latestDurationMs by rememberUpdatedState(durationMs)

    LaunchedEffect(frames, tileMs) {
        snapshotFlow {
            val shown = latestScale()
            val last = (latestDurationMs - 1) / tileMs
            val first = (shown.msAt(0f) / tileMs).coerceIn(0, last)
            first..(shown.msAt(shown.widthPx) / tileMs).coerceIn(first, last)
        }.collectLatest { tiles ->
            val middle = (tiles.first + tiles.last) / 2
            // 보이는 가운데부터 채우고, 다 채우면 바로 옆 그림을 미리 뽑는다.
            (tiles.first - 2..tiles.last + 2).filter { it >= 0 && it * tileMs < latestDurationMs }
                .sortedBy { abs(it - middle) }.forEach { frames.loadNear(it * tileMs) }
        }
    }
    LaunchedEffect(drag) {
        val active = drag
        if (active == null) {
            if (heldCenterMs != null) {
                settle.snapTo(0f)
                settle.animateTo(1f, tween(220, easing = VideoEasing))
                heldCenterMs = null
            }
            return@LaunchedEffect
        }
        settle.snapTo(0f)
        val edgePx = with(density) { 32.dp.toPx() }
        var previous = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            val push = when {
                active.fingerX < edgePx -> (active.fingerX - edgePx) / edgePx
                active.fingerX > widthPx - edgePx -> (active.fingerX - (widthPx - edgePx)) / edgePx
                else -> 0f
            }.coerceIn(-1f, 1f)
            val center = heldCenterMs
            if (push != 0f && center != null) {
                // 끝까지 밀면 1초에 띠 한 폭을 넘긴다.
                val shifted = center + push * widthPx / pxPerMs * (now - previous) / 1_000_000_000f
                heldCenterMs = shifted.coerceIn(0f, latestDurationMs.toFloat())
                latestMoveEdge(EdgeMove(active.clipId, active.edge,
                    latestScale().msAt(active.fingerX - active.grabOffsetPx), finished = false))
            }
            previous = now
        }
    }

    val gestures = Modifier.pointerInput(Unit) {
        awaitEachGesture {
            val down = awaitFirstDown()
            val shown = latestScale()
            val clip = draft.selected
            val grabbed = clip?.let {
                grabbedEdge(down.position.x, shown.xOf(it.range.startMs), shown.xOf(it.range.endMs), HANDLE_REACH.toPx())
            }
            val moved = awaitHorizontalTouchSlopOrCancellation(down.id) { change, _ -> change.consume() }
            if (moved == null) {
                if (currentEvent.releasedCleanly(down.id)) {
                    val tappedMs = when (grabbed) {
                        ClipEdge.Start -> clip.range.startMs
                        ClipEdge.End -> clip.range.endMs
                        null -> shown.msAt(down.position.x).coerceIn(0, latestDurationMs)
                    }
                    if (grabbed == null) draft.selectAt(tappedMs)
                    latestScrub(tappedMs)
                    latestFinishScrub()
                }
                return@awaitEachGesture
            }
            if (grabbed != null) {
                val edgeMs = if (grabbed == ClipEdge.Start) clip.range.startMs else clip.range.endMs
                val active = EdgeDrag(clip.id, grabbed, edgeMs, down.position.x - shown.xOf(edgeMs), moved.position.x)
                heldCenterMs = shown.centerMs
                drag = active
                var endMs = edgeMs
                val move = {
                    endMs = latestScale().msAt(active.fingerX - active.grabOffsetPx)
                    latestMoveEdge(EdgeMove(active.clipId, active.edge, endMs, finished = false))
                }
                var completed = false
                try {
                    move()
                    completed = horizontalDrag(moved.id) { change ->
                        change.consume()
                        active.fingerX = change.position.x
                        move()
                    }
                    if (completed) endMs = latestScale().msAt(active.fingerX - active.grabOffsetPx)
                } finally {
                    // 도중에 끊긴 끌기는 처음 자리로 되돌린다.
                    drag = null
                    latestMoveEdge(EdgeMove(active.clipId, active.edge, if (completed) endMs else active.originalMs, finished = true))
                }
            } else {
                var targetMs = shown.centerMs - (moved.position.x - down.position.x) / pxPerMs
                val move = {
                    targetMs = targetMs.coerceIn(0f, latestDurationMs.toFloat())
                    latestScrub(targetMs.toLong())
                }
                try {
                    move()
                    horizontalDrag(moved.id) { change ->
                        targetMs -= change.positionChange().x / pxPerMs
                        change.consume()
                        move()
                    }
                } finally {
                    latestFinishScrub()
                }
            }
        }
    }

    val colors = MaterialTheme.colorScheme
    val label = stringResource(R.string.clip_strip)
    val startHere = stringResource(R.string.clip_move_start_here)
    val endHere = stringResource(R.string.clip_move_end_here)
    Box(modifier) {
        Canvas(Modifier.fillMaxWidth().height(STRIP_HEIGHT + 8.dp).clipToBounds().systemGestureExclusion()
            .onSizeChanged { widthPx = it.width }.then(gestures)
            .semantics {
                contentDescription = label
                val selected = draft.selected ?: return@semantics
                customActions = listOf(
                    CustomAccessibilityAction(startHere) {
                        moveEdge(EdgeMove(selected.id, ClipEdge.Start, positionMs(), finished = true))
                        true
                    },
                    CustomAccessibilityAction(endHere) {
                        moveEdge(EdgeMove(selected.id, ClipEdge.End, positionMs(), finished = true))
                        true
                    },
                )
            }) {
            val shown = scale()
            val top = (size.height - STRIP_HEIGHT.toPx()) / 2
            drawTiles(frames, shown, tileMs, tileWidthPx, durationMs, top, colors.surfaceVariant)
            val openStartMs = draft.openStartMs
            val open = openStartMs?.let { ClipRange(it, position().coerceAtLeast(it)) }
            val kept = keptRanges(draft.ranges + listOfNotNull(open))
            if (kept.isNotEmpty()) dimOutside(kept, shown, durationMs, top)
            kept.forEach {
                drawRect(colors.primary, Offset(shown.xOf(it.startMs), top), Size((it.lengthMs * pxPerMs), 2.dp.toPx()))
            }
            draft.selected?.let { drawHandles(shown.xOf(it.range.startMs), shown.xOf(it.range.endMs), top, colors.primary, colors.onPrimary) }
            if (openStartMs != null) drawHandle(shown.xOf(openStartMs), ClipEdge.Start, top, colors.primary, colors.onPrimary)
            val playhead = shown.xOf(position())
            drawRect(Color.Black.copy(alpha = 0.6f), Offset(playhead - 2.dp.toPx(), 0f), Size(4.dp.toPx(), size.height))
            drawRect(Color.White, Offset(playhead - 1.dp.toPx(), 0f), Size(2.dp.toPx(), size.height))
        }
        drag?.let { active ->
            val edgeMs = draft.items.firstOrNull { it.id == active.clipId }?.range
                ?.let { if (active.edge == ClipEdge.Start) it.startMs else it.endMs } ?: return@let
            val bubbleWidth = 88.dp
            Box(Modifier.offset {
                val half = bubbleWidth.toPx() / 2
                val x = (latestScale().xOf(edgeMs) - half).coerceIn(0f, (widthPx - half * 2).coerceAtLeast(0f))
                IntOffset(x.roundToInt(), -28.dp.roundToPx())
            }.width(bubbleWidth).background(colors.primary, RoundedCornerShape(4.dp)).padding(vertical = 2.dp)
                .clearAndSetSemantics {}, contentAlignment = androidx.compose.ui.Alignment.Center) {
                Text(formatClipTime(edgeMs), color = colors.onPrimary,
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"))
            }
        }
    }
}

private fun PointerEvent.releasedCleanly(id: PointerId): Boolean =
    changes.any { it.id == id && it.previousPressed && !it.pressed && !it.isConsumed }

private fun DrawScope.drawTiles(frames: SceneFrames, scale: StripScale, tileMs: Long, tileWidthPx: Float, durationMs: Long,
    top: Float, empty: Color) {
    val height = STRIP_HEIGHT.toPx()
    val endX = scale.xOf(durationMs).coerceAtMost(size.width)
    val startX = scale.xOf(0).coerceAtLeast(0f)
    if (endX <= startX) return
    drawRect(empty, Offset(startX, top), Size(endX - startX, height))
    drawContext.canvas.save()
    drawContext.canvas.clipRect(startX, top, endX, top + height)
    var tile = (scale.msAt(0f) / tileMs).coerceAtLeast(0)
    while (scale.xOf(tile * tileMs) < endX) {
        frames.near(tile * tileMs)?.let { image ->
            drawImage(image, dstOffset = IntOffset(scale.xOf(tile * tileMs).roundToInt(), top.roundToInt()),
                dstSize = IntSize(ceil(tileWidthPx).toInt() + 1, height.roundToInt()))
        }
        tile++
    }
    drawContext.canvas.restore()
}

private fun DrawScope.dimOutside(kept: List<ClipRange>, scale: StripScale, durationMs: Long, top: Float) {
    var fromX = scale.xOf(0)
    (kept.map { scale.xOf(it.startMs) to scale.xOf(it.endMs) } + (scale.xOf(durationMs) to 0f)).forEach { (startX, endX) ->
        val left = fromX.coerceIn(0f, size.width)
        val right = startX.coerceIn(0f, size.width)
        if (right > left) drawRect(Color.Black.copy(alpha = 0.65f), Offset(left, top), Size(right - left, STRIP_HEIGHT.toPx()))
        fromX = endX
    }
}

private fun DrawScope.drawHandles(startX: Float, endX: Float, top: Float, color: Color, mark: Color) {
    val line = 2.dp.toPx()
    drawRect(color, Offset(startX, top), Size(endX - startX, line))
    drawRect(color, Offset(startX, top + STRIP_HEIGHT.toPx() - line), Size(endX - startX, line))
    drawHandle(startX, ClipEdge.Start, top, color, mark)
    drawHandle(endX, ClipEdge.End, top, color, mark)
}

/** 구간 바깥쪽에 붙은 손잡이. 안쪽 모서리가 구간의 끝이다. */
private fun DrawScope.drawHandle(edgeX: Float, edge: ClipEdge, top: Float, color: Color, mark: Color) {
    val width = HANDLE_WIDTH.toPx()
    val height = STRIP_HEIGHT.toPx()
    val left = if (edge == ClipEdge.Start) edgeX - width else edgeX
    val round = CornerRadius(6.dp.toPx())
    val square = CornerRadius.Zero
    val outer = RoundRect(Rect(left, top, left + width, top + height),
        topLeft = if (edge == ClipEdge.Start) round else square, bottomLeft = if (edge == ClipEdge.Start) round else square,
        topRight = if (edge == ClipEdge.End) round else square, bottomRight = if (edge == ClipEdge.End) round else square)
    drawPath(Path().apply { addRoundRect(outer) }, color)
    drawRect(mark, Offset(left + width / 2 - 1.dp.toPx(), top + height / 2 - 8.dp.toPx()), Size(2.dp.toPx(), 16.dp.toPx()))
}

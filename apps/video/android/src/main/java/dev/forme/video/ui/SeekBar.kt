package dev.forme.video.ui

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderState
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import dev.forme.video.R
import dev.forme.video.player.ClipRange

/** 재생 중에는 시간 문구가 바뀔 때만 재생바를 다시 그린다. 3분보다 짧은 영상은 손잡이가 뛰어 보이지 않게 더 자주 그린다. */
internal fun seekBarPosition(positionMs: Long, durationMs: Long): Long {
    val stepMs = if (durationMs >= 180_000) 1_000L else 250L
    return positionMs - positionMs % stepMs
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SeekBar(
    position: () -> Long,
    durationMs: Long,
    enabled: Boolean,
    onSeek: (positionMs: Long, tapped: Boolean) -> Unit,
    onSeekFinished: () -> Unit,
    modifier: Modifier = Modifier,
    clips: List<ClipRange> = emptyList(),
) {
    var dragging by remember { mutableStateOf<Float?>(null) }
    var tapping by remember { mutableStateOf(false) }
    val maximum = durationMs.toFloat().coerceAtLeast(1f)
    val latestPosition by rememberUpdatedState(position)
    val positionMs by remember { derivedStateOf { latestPosition() } }
    val shownPosition = (dragging ?: positionMs.toFloat()).coerceIn(0f, maximum)
    val fraction = shownPosition / maximum
    val thickness by animateDpAsState(if (dragging != null) 6.dp else 3.dp,
        tween(120, easing = VideoEasing), label = "seekTrack")
    val thumbSize by animateDpAsState(if (dragging != null) 18.dp else 12.dp,
        tween(120, easing = VideoEasing), label = "seekThumb")
    val colors = MaterialTheme.colorScheme
    val seekLabel = stringResource(R.string.seek)
    val currentTime = formatTime(shownPosition.toLong())
    val totalTime = formatTime(durationMs)
    val timeStyle = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum")
    val textMeasurer = rememberTextMeasurer()
    val timeWidthPx = maxOf(
        textMeasurer.measure(currentTime, timeStyle).size.width,
        textMeasurer.measure(totalTime, timeStyle).size.width,
    )
    val timeWidth = with(LocalDensity.current) { timeWidthPx.toDp() }
    val timeText = "$currentTime / $totalTime"
    val valueRange = 0f..maximum
    // Material3 1.5에서 value와 thumb, track을 함께 받던 실험 API가 빠졌다.
    // 그 API가 안에서 하듯, 범위마다 상태를 만들고 보여 줄 위치를 매번 넣는다.
    val sliderState = remember(valueRange) { SliderState(value = shownPosition, trackRange = valueRange) }
    sliderState.value = shownPosition

    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(currentTime, style = timeStyle, textAlign = TextAlign.Start,
            modifier = Modifier.width(timeWidth).clearAndSetSemantics {})
        BoxWithConstraints(Modifier.weight(1f)) {
            Slider(
                state = sliderState,
                onValueChange = {
                    val tapped = tapping && dragging == null
                    dragging = it
                    onSeek(it.toLong(), tapped)
                },
                onValueChangeFinished = { onSeekFinished(); dragging = null },
                enabled = enabled,
                modifier = Modifier.fillMaxWidth().observeTapRelease(enabled) { tapping = it }.semantics {
                    contentDescription = seekLabel
                    stateDescription = timeText
                },
                thumb = { SliderThumb(thumbSize, enabled) },
                track = { slider ->
                    SliderTrack((slider.value / maximum).coerceIn(0f, 1f), thickness, enabled) { start, end ->
                        // 편집에서 고른 구간은 재생한 부분과 구분되게 막대 위쪽에 두껍게 얹는다.
                        clips.forEach { clip ->
                            val from = start + (end - start) * (clip.startMs / maximum).coerceIn(0f, 1f)
                            val to = start + (end - start) * (clip.endMs / maximum).coerceIn(0f, 1f)
                            val above = size.height / 2 - 9.dp.toPx()
                            drawLine(colors.primary, Offset(from, above), Offset(to, above), 4.dp.toPx())
                        }
                    }
                },
            )
            if (dragging != null) {
                // 말풍선은 손잡이를 따라가되 양 끝에서 화면 밖으로 나가지 않는다.
                val bubbleWidth = 88.dp.coerceAtMost(maxWidth)
                val thumbCenter = thumbSize / 2 + (maxWidth - thumbSize) * fraction
                val bubbleOffset = (thumbCenter - bubbleWidth / 2).coerceIn(0.dp, maxWidth - bubbleWidth)
                Box(Modifier.offset(x = bubbleOffset, y = (-28).dp).width(bubbleWidth)
                    .background(colors.primary, RoundedCornerShape(4.dp)).padding(vertical = 2.dp)
                    .clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
                    Text(formatTime(shownPosition.toLong()), color = colors.onPrimary,
                        style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        Text(totalTime, style = timeStyle, textAlign = TextAlign.End,
            modifier = Modifier.width(timeWidth).clearAndSetSemantics {})
    }
}

@Composable
internal fun SliderThumb(size: Dp, enabled: Boolean = true) {
    Box(Modifier.size(size).background(
        MaterialTheme.colorScheme.primary.copy(alpha = if (enabled) 1f else 0.4f), CircleShape))
}

/** 가는 막대에 [share]만큼 밝게 채운다. [drawAbove]는 글 방향을 반영한 막대의 시작과 끝 x를 받는다. */
@Composable
internal fun SliderTrack(share: Float, thickness: Dp, enabled: Boolean = true,
    drawAbove: DrawScope.(start: Float, end: Float) -> Unit = { _, _ -> }) {
    val colors = MaterialTheme.colorScheme
    Canvas(Modifier.fillMaxWidth().height(thickness)) {
        val start = if (layoutDirection == LayoutDirection.Rtl) size.width else 0f
        val end = if (layoutDirection == LayoutDirection.Rtl) 0f else size.width
        val centerY = size.height / 2
        drawLine(colors.outline.copy(alpha = if (enabled) 1f else 0.4f),
            Offset(start, centerY), Offset(end, centerY), size.height, StrokeCap.Round)
        if (share > 0f) drawLine(colors.primary.copy(alpha = if (enabled) 1f else 0.4f),
            Offset(start, centerY), Offset(start + (end - start) * share, centerY), size.height, StrokeCap.Round)
        drawAbove(start, end)
    }
}

// Slider가 손을 뗀 위치를 처리하는 동안에만 탭이라고 알린다. 입력을 소비하거나 위치를 직접 계산하지 않는다.
private fun Modifier.observeTapRelease(enabled: Boolean, onRelease: (Boolean) -> Unit) = pointerInput(enabled) {
    if (!enabled) return@pointerInput
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        if (down.type != PointerType.Touch) return@awaitEachGesture
        while (true) {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            val change = event.changes.singleOrNull() ?: break
            if (change.id != down.id || (change.position - down.position).getDistance() > viewConfiguration.touchSlop) break
            if (!change.pressed) {
                onRelease(true)
                try {
                    awaitPointerEvent(PointerEventPass.Final)
                } finally {
                    onRelease(false)
                }
                break
            }
        }
    }
}

package dev.forme.video.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import dev.forme.video.R
import dev.forme.video.player.PLAYBACK_RATES
import dev.forme.video.player.finePlaybackRate
import dev.forme.video.player.formatPlaybackRate
import dev.forme.video.player.rateAtPosition
import dev.forme.video.player.ratePosition
import dev.forme.video.player.stepPlaybackRate
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.tanh

private val THUMB_SIZE = 18.dp

/** 오른쪽 가장자리에 빠르게, 현재 속도(누르면 세밀한 조절), 느리게를 세로로 둔다. 조절판이 열리면 그쪽 버튼과 헷갈리지 않게 숫자만 남긴다. */
@Composable
internal fun SpeedControls(rate: Float, enabled: Boolean, panelOpen: Boolean, changeRate: (Float) -> Unit, togglePanel: () -> Unit,
    modifier: Modifier) {
    val rateText = formatPlaybackRate(rate)
    val openLabel = stringResource(if (panelOpen) R.string.speed_close else R.string.speed_open, rateText)
    val highlighted = rate != 1f || panelOpen
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        if (panelOpen) Spacer(Modifier.size(48.dp)) else {
            SpeedStepButton(R.drawable.ic_add, R.string.speed_faster, enabled && rate < PLAYBACK_RATES.last()) {
                changeRate(stepPlaybackRate(rate, 1))
            }
        }
        Box(Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp)
            .clickable(enabled = enabled, role = Role.Button, onClickLabel = openLabel, onClick = togglePanel)
            .clearAndSetSemantics { contentDescription = openLabel },
            contentAlignment = Alignment.Center) {
            Text(stringResource(R.string.speed_value, rateText),
                color = if (highlighted) MaterialTheme.colorScheme.onPrimary else Color.White,
                style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum"),
                modifier = Modifier
                    .background(if (highlighted) MaterialTheme.colorScheme.primary else Color.Black.copy(alpha = 0.4f), CircleShape)
                    .padding(horizontal = 8.dp, vertical = 3.dp))
        }
        if (panelOpen) Spacer(Modifier.size(48.dp)) else {
            SpeedStepButton(R.drawable.ic_remove, R.string.speed_slower, enabled && rate > PLAYBACK_RATES.first()) {
                changeRate(stepPlaybackRate(rate, -1))
            }
        }
    }
}

/** 지금 속도와 0.05배 버튼, 눈금 막대. 가로 화면에서는 낮은 높이에 맞춰 한 줄로 눕힌다. */
@Composable
internal fun SpeedPanel(rate: Float, changeRate: (Float) -> Unit, landscape: Boolean, modifier: Modifier) {
    val slower = @Composable {
        SpeedStepButton(R.drawable.ic_remove, R.string.speed_finer_slower, rate > PLAYBACK_RATES.first()) {
            changeRate(finePlaybackRate(rate, -1))
        }
    }
    val faster = @Composable {
        SpeedStepButton(R.drawable.ic_add, R.string.speed_finer_faster, rate < PLAYBACK_RATES.last()) {
            changeRate(finePlaybackRate(rate, 1))
        }
    }
    val value = @Composable {
        Text(stringResource(R.string.speed_value, formatPlaybackRate(rate)), maxLines = 1, textAlign = TextAlign.Center,
            style = MaterialTheme.typography.headlineLarge.copy(fontFeatureSettings = "tnum"),
            modifier = Modifier.widthIn(min = 104.dp).clearAndSetSemantics {})
    }
    Surface(modifier, color = Color.Black.copy(alpha = 0.75f), shape = MaterialTheme.shapes.small) {
        if (landscape) Row(Modifier.padding(horizontal = 12.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            slower()
            value()
            faster()
            SpeedScale(rate, changeRate, Modifier.weight(1f).padding(start = 12.dp))
        } else Column(Modifier.padding(horizontal = 12.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                slower()
                value()
                faster()
            }
            SpeedScale(rate, changeRate, Modifier.fillMaxWidth())
        }
    }
}

/** 버튼이 오가는 단계마다 같은 폭을 둔 눈금. 단계의 숫자를 누르면 그 속도로 바로 간다. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SpeedScale(rate: Float, changeRate: (Float) -> Unit, modifier: Modifier) {
    val label = stringResource(R.string.speed)
    val rateText = stringResource(R.string.speed_value, formatPlaybackRate(rate))
    val colors = MaterialTheme.colorScheme
    val lastPosition = PLAYBACK_RATES.lastIndex.toFloat()
    val sliderState = remember { SliderState(value = ratePosition(rate), trackRange = 0f..lastPosition) }
    sliderState.value = ratePosition(rate)
    // 끝을 넘겨 끌면 막대가 조금 늘어나 더 갈 곳이 없음을 알리고, 놓으면 돌아온다. 속도는 끝 값 그대로다.
    var overshootPx by remember { mutableFloatStateOf(0f) }
    val stretchPx by animateFloatAsState(overshootPx,
        if (overshootPx == 0f) tween(260, easing = VideoEasing) else snap(), label = "speedLimit")
    Column(modifier) {
        Slider(state = sliderState, onValueChange = { changeRate(rateAtPosition(it)) }, onValueChangeFinished = {},
            modifier = Modifier.fillMaxWidth().observeOvershoot { overshootPx = it }.graphicsLayer {
                scaleX = 1f + abs(stretchPx) / size.width.coerceAtLeast(1f)
                transformOrigin = TransformOrigin(if (stretchPx < 0f) 1f else 0f, 0.5f)
            }.semantics {
                contentDescription = label
                stateDescription = rateText
            },
            thumb = { SliderThumb(THUMB_SIZE) },
            track = { slider ->
                SliderTrack(slider.value / lastPosition, 3.dp) { start, end ->
                    PLAYBACK_RATES.indices.forEach { index ->
                        val x = start + (end - start) * index / lastPosition
                        val reached = index <= slider.value
                        drawLine(if (reached) colors.primary else colors.outline,
                            Offset(x, size.height / 2 - 5.dp.toPx()), Offset(x, size.height / 2 + 5.dp.toPx()), 2.dp.toPx())
                    }
                }
            })
        SpeedLabels(rate, changeRate)
    }
}

@Composable
private fun SpeedLabels(rate: Float, changeRate: (Float) -> Unit) {
    Layout(content = {
        PLAYBACK_RATES.forEach { step ->
            val description = stringResource(R.string.speed_choose, formatPlaybackRate(step))
            Box(Modifier.clickable(role = Role.Button) { changeRate(step) }.clearAndSetSemantics { contentDescription = description },
                contentAlignment = Alignment.TopCenter) {
                Text(formatPlaybackRate(step).removeSuffix(".0"), maxLines = 1,
                    color = if (step == rate) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                    style = (if (step == rate) MaterialTheme.typography.labelLarge else MaterialTheme.typography.labelMedium)
                        .copy(fontFeatureSettings = "tnum"))
            }
        }
    }) { labels, constraints ->
        // 눈금은 손잡이 반지름만큼 안쪽에서 시작하므로 숫자도 같은 자리에 맞춘다.
        val inset = THUMB_SIZE.toPx() / 2
        val spacing = (constraints.maxWidth - inset * 2) / (labels.size - 1)
        val placed = labels.map { it.measure(Constraints.fixed(spacing.toInt(), 40.dp.roundToPx())) }
        layout(constraints.maxWidth, 40.dp.roundToPx()) {
            placed.forEachIndexed { index, item -> item.place((inset + spacing * index - item.width / 2f).roundToInt(), 0) }
        }
    }
}

/** 끝을 넘긴 거리를 늘어날 길이로 바꾼다. 처음에는 손을 따라가다 [limit]에서 멈춘다. */
internal fun limitStretch(distance: Float, limit: Float): Float = limit * tanh(distance / (limit * 2))

private fun Modifier.observeOvershoot(onChange: (Float) -> Unit) = pointerInput(Unit) {
    val limit = 18.dp.toPx()
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        try {
            while (true) {
                val change = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: break
                if (!change.pressed) break
                val x = change.position.x
                onChange(limitStretch(x - x.coerceIn(0f, size.width.toFloat()), limit))
            }
        } finally {
            onChange(0f)
        }
    }
}

@Composable
private fun SpeedStepButton(icon: Int, label: Int, enabled: Boolean, onClick: () -> Unit) {
    VideoIconButton(onClick, Modifier.size(48.dp), enabled = enabled) {
        Box(Modifier.size(36.dp).background(Color.Black.copy(alpha = 0.4f), CircleShape),
            contentAlignment = Alignment.Center) {
            Icon(painterResource(icon), stringResource(label), Modifier.size(20.dp))
        }
    }
}

package dev.forme.english.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

// vaul처럼 움직이는 바텀시트(2026-11-29 사용자 요청 "바텀시트만 vaul 처럼 더 좋게", 완성작 src/sheet.tsx).
// 시트는 화면 아래에 붙어 손잡이와 함께 올라오고, 그동안 뒤 화면은 0.93배로 줄며 12dp 내려가 위 모서리가 둥글어지고
// 40%까지 어두워진다. 아래로 끌면 손가락을 따라오고, 높이의 25%를 넘기거나 초속 500dp보다 빠르게 내리면 닫힌다.

private const val CLOSE_DISTANCE_RATIO = 0.25f
private val CloseVelocity = 500.dp
private const val BACK_SCALE = 0.07f
private val BackOffset = 12.dp
private val BackRadius = 14.dp
private const val SCRIM_ALPHA = 0.4f

/**
 * content 위에 시트를 띄우는 층. open이 참이면 시트가 올라오고, 덮개를 누르거나 뒤로 가기, 끌어 내리기로 닫으면
 * onDismiss를 부른다. 시트가 내려가는 동안에도 sheet 내용을 그대로 그린다.
 */
@Composable
fun SheetHost(open: Boolean, onDismiss: () -> Unit, sheet: @Composable ColumnScope.() -> Unit, content: @Composable () -> Unit) {
    val colors = EnglishTheme.colors
    val density = LocalDensity.current
    // 0은 시트가 없는 상태, 1은 시트가 다 올라온 상태. 들고 나는 움직임과 끌기가 같은 값을 움직인다.
    val progress = remember { Animatable(0f) }
    var sheetHeight by remember { mutableIntStateOf(1) }
    var visible by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(open) {
        if (open) {
            visible = true
            progress.animateTo(1f, tween(Motion.SHEET_MS, easing = Motion.Sheet))
        } else if (visible) {
            progress.animateTo(0f, tween(Motion.SHEET_MS, easing = Motion.Sheet))
            visible = false
        }
    }
    BackHandler(enabled = open, onBack = onDismiss)

    Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
        val p = progress.value
        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    val scale = 1f - BACK_SCALE * p
                    scaleX = scale
                    scaleY = scale
                    transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0.5f, 0f)
                    translationY = BackOffset.toPx() * p
                    shape = RoundedCornerShape(BackRadius * p)
                    clip = p > 0f
                },
        ) {
            content()
        }
        if (visible) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer { alpha = SCRIM_ALPHA * progress.value }
                    .background(Color.Black)
                    .semantics { contentDescription = "닫기" }
                    .clickable(remember { MutableInteractionSource() }, indication = null, onClick = onDismiss),
            )
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .onSizeChanged { sheetHeight = it.height.coerceAtLeast(1) }
                    .graphicsLayer { translationY = (1f - progress.value) * sheetHeight }
                    .clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp))
                    .background(colors.card)
                    .draggable(
                        orientation = Orientation.Vertical,
                        enabled = open,
                        state = rememberDraggableState { delta ->
                            // 위로는 끌리지 않고, 아래로 끈 만큼 시트와 뒤 화면이 따라온다
                            scope.launch { progress.snapTo((progress.value - delta / sheetHeight).coerceIn(0f, 1f)) }
                        },
                        onDragStopped = { velocity ->
                            val dragged = 1f - progress.value
                            if (dragged > CLOSE_DISTANCE_RATIO || velocity > with(density) { CloseVelocity.toPx() }) {
                                onDismiss()
                            } else {
                                progress.animateTo(1f, tween(Motion.SHEET_MS, easing = Motion.Sheet))
                            }
                        },
                    )
                    .navigationBarsPadding()
                    .padding(start = 24.dp, end = 24.dp, top = 12.dp, bottom = 28.dp),
            ) {
                Box(
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .padding(bottom = 24.dp)
                        .size(width = 48.dp, height = 6.dp)
                        .background(colors.line, RoundedCornerShape(percent = 50)),
                )
                sheet()
            }
        }
    }
}

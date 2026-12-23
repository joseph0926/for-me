package dev.forme.music.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch

/**
 * 화면 아래에 잠깐 띄우는 안내.
 * [isResult]는 사용자가 방금 한 편집의 결과다. 이어서 다른 편집을 하면 앞의 결과는 기다리지 않고 새 결과로 바꾼다.
 */
class Notice(val text: String, val isResult: Boolean = false, val undo: (() -> Unit)? = null)

/** 되돌리기로 돌아온 줄의 자리. 대기열이면 [playlistId]가 null이다. */
data class RestoredRow(val position: Int, val uri: String, val playlistId: Long? = null)

/** 안내를 차례로 보여 준다. 재생 오류처럼 사용자가 부르지 않은 안내는 끝까지 보인 뒤 다음으로 넘어간다. */
suspend fun SnackbarHostState.showNotices(notices: Flow<Notice>) = coroutineScope {
    var shown: Notice? = null
    var showing: Job? = null
    notices.collect { notice ->
        if (notice.isResult && shown?.isResult == true) showing?.cancel()
        showing?.join()
        shown = notice
        showing = launch {
            val answer = showSnackbar(
                message = notice.text,
                actionLabel = if (notice.undo != null) "되돌리기" else null,
                duration = if (notice.undo != null) SnackbarDuration.Long else SnackbarDuration.Short,
            )
            if (answer == SnackbarResult.ActionPerformed) notice.undo?.invoke()
        }
    }
}

private const val GLOW_HOLD_MS = 224L
private const val GLOW_FADE_MS = 96

/** [lit]이 되면 줄의 바탕에 [color]를 잠깐 깔았다가 걷는다. 되돌리기로 돌아온 줄을 알린다. */
@Composable
fun Modifier.restoredGlow(lit: Boolean, color: Color): Modifier {
    val glow = remember { Animatable(0f) }
    LaunchedEffect(lit) {
        if (!lit) return@LaunchedEffect
        glow.snapTo(1f)
        delay(GLOW_HOLD_MS)
        glow.animateTo(0f, tween(GLOW_FADE_MS))
    }
    return drawBehind { if (glow.value > 0f) drawRect(color, alpha = glow.value) }
}

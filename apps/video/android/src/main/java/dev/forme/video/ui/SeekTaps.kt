package dev.forme.video.ui

import androidx.compose.ui.geometry.Size
import kotlin.math.tanh

/** VLC가 화면 가운데에 원래 비율로 맞춘 영상 크기. 입력과 출력은 같은 단위를 쓴다. */
internal fun fittedVideoSize(width: Float, height: Float, aspect: Float?): Size {
    if (aspect == null) return Size(width, height)
    return Size(minOf(width, height * aspect), minOf(height, width / aspect))
}

/** 영상 영역을 가로로 나눈 터치 자리. 양옆과 가운데의 폭 비율은 1 : 1.2 : 1이다. */
internal enum class TapZone { Left, Center, Right }

internal const val DOUBLE_TAP_WINDOW_MS = 260L
internal const val SEEK_FLASH_MS = 700L
internal const val SEEK_STEP_SECONDS = 10

internal fun tapZone(x: Float, width: Float): TapZone {
    val side = width / 3.2f
    return when {
        x < side -> TapZone.Left
        x > width - side -> TapZone.Right
        else -> TapZone.Center
    }
}

internal sealed interface TapDecision {
    /** 그쪽으로 10초 이동한다. */
    data object Seek : TapDecision

    /** 한 번 누르기로 보고 [delayMs] 뒤에 조작을 보이거나 숨긴다. 그 사이 같은 쪽을 또 누르면 취소된다. */
    data class Single(val delayMs: Long) : TapDecision
}

/**
 * 가운데는 한 번 누르기를 바로 처리한다. 양옆은 두 번째 누르기를 기다리고,
 * 이동 표시가 떠 있는 동안에는 같은 쪽을 한 번만 눌러도 10초씩 더 간다.
 */
internal fun decideTap(zone: TapZone, flashZone: TapZone?, pendingZone: TapZone?): TapDecision = when {
    zone == TapZone.Center -> TapDecision.Single(0)
    zone == flashZone || zone == pendingZone -> TapDecision.Seek
    else -> TapDecision.Single(DOUBLE_TAP_WINDOW_MS)
}

/** 가장자리 표시에 쓰는 이동 묶음. 같은 쪽으로 이어 누르면 초가 쌓이고, 반대쪽이면 새로 센다. */
internal data class SeekFlash(val zone: TapZone, val totalSeconds: Int?, val version: Int)

/** 영상 영역을 왼쪽 끝에서 오른쪽 끝까지 끌면 이만큼 이동한다. */
internal const val DRAG_SEEK_FULL_WIDTH_MS = 90_000L

/** 범위를 넘긴 거리는 표시만 바꾸고, 재생기와 시간 표시는 같은 목표를 쓴다. */
internal data class DragSeek(val startMs: Long, val targetMs: Long, val excessMs: Long = 0) {
    val resistance: Float get() = tanh(excessMs / 5_000f)
}

internal fun dragSeekAt(startMs: Long, dragPx: Float, widthPx: Float, durationMs: Long): DragSeek {
    if (widthPx <= 0f) return DragSeek(startMs, startMs)
    val requested = startMs + (dragPx / widthPx * DRAG_SEEK_FULL_WIDTH_MS).toLong()
    val maximum = durationMs.takeIf { it > 0 } ?: Long.MAX_VALUE
    val target = requested.coerceIn(0, maximum)
    return DragSeek(startMs, target, requested - target)
}

/** 한 칸을 다 이동하지 못하면 누적 초 대신 해당 방향의 경계를 표시한다. */
internal fun nextSeekFlash(current: SeekFlash?, zone: TapZone, movedMs: Long): SeekFlash {
    val previous = current?.takeIf { it.zone == zone }?.totalSeconds ?: 0
    val total = if (movedMs < SEEK_STEP_SECONDS * 1_000L) null else previous + SEEK_STEP_SECONDS
    return SeekFlash(zone, total, (current?.version ?: 0) + 1)
}

package dev.forme.video.player

import java.util.Locale
import kotlin.math.roundToInt

/** 재생 화면의 속도 버튼이 오가는 단계. 1배가 기본이고 양 끝이 고를 수 있는 범위다. */
internal val PLAYBACK_RATES = listOf(0.25f, 0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f, 3f, 4f)

/** 1배를 나눈 세밀한 칸 수. 한 칸은 0.05배다. */
private const val FINE_STEPS_PER_RATE = 20

/** 현재 속도에서 [direction](1은 빠르게, -1은 느리게) 쪽 다음 단계를 돌려준다. 양 끝에서는 그대로 둔다. */
internal fun stepPlaybackRate(current: Float, direction: Int): Float =
    (if (direction > 0) PLAYBACK_RATES.firstOrNull { it > current } else PLAYBACK_RATES.lastOrNull { it < current })
        ?: current

/** [rate]에 가장 가까운 0.05배 단위 속도에서 [steps]칸 옮긴다. 범위를 넘으면 끝 값이다. */
internal fun finePlaybackRate(rate: Float, steps: Int = 0): Float =
    ((rate * FINE_STEPS_PER_RATE).roundToInt() + steps).toFloat().div(FINE_STEPS_PER_RATE)
        .coerceIn(PLAYBACK_RATES.first(), PLAYBACK_RATES.last())

/** 눈금 위의 자리. [PLAYBACK_RATES]의 단계마다 1씩 늘고 그 사이는 고르게 나눈다. 자주 쓰는 느린 속도도 같은 폭을 갖는다. */
internal fun ratePosition(rate: Float): Float {
    val lower = PLAYBACK_RATES.indexOfLast { it <= rate }.coerceIn(0, PLAYBACK_RATES.size - 2)
    val from = PLAYBACK_RATES[lower]
    return (lower + (rate - from) / (PLAYBACK_RATES[lower + 1] - from)).coerceIn(0f, PLAYBACK_RATES.lastIndex.toFloat())
}

/** 눈금 위의 [position]이 가리키는 0.05배 단위 속도. */
internal fun rateAtPosition(position: Float): Float {
    val lower = position.toInt().coerceIn(0, PLAYBACK_RATES.size - 2)
    val from = PLAYBACK_RATES[lower]
    return finePlaybackRate(from + (position - lower) * (PLAYBACK_RATES[lower + 1] - from))
}

/** 소수 첫째 자리까지는 `1.0`, `1.5`처럼, 그보다 잘게 나뉘면 `0.75`처럼 쓴다. */
internal fun formatPlaybackRate(rate: Float): String =
    if ((rate * 10).let { it == Math.round(it).toFloat() }) String.format(Locale.ROOT, "%.1f", rate)
    else String.format(Locale.ROOT, "%.2f", rate)

/** 탐색 뒤 재생한 구간만 당시 배속으로 합산해 뒤늦은 시각 알림을 판정한다. */
internal class SeekPlaybackClock(private var rate: Float) {
    private var startedAtMs: Long? = null
    private var accumulatedMs = 0.0

    fun start(nowMs: Long) {
        if (startedAtMs == null) startedAtMs = nowMs
    }

    fun pause(nowMs: Long) {
        accumulatedMs += currentIntervalMs(nowMs)
        startedAtMs = null
    }

    fun setRate(newRate: Float, nowMs: Long) {
        if (startedAtMs != null) {
            accumulatedMs += currentIntervalMs(nowMs)
            startedAtMs = nowMs
        }
        rate = newRate
    }

    fun reset() {
        startedAtMs = null
        accumulatedMs = 0.0
    }

    fun elapsedMediaMs(nowMs: Long): Long = (accumulatedMs + currentIntervalMs(nowMs)).toLong()

    private fun currentIntervalMs(nowMs: Long): Double =
        startedAtMs?.let { (nowMs - it) * rate.toDouble() } ?: 0.0
}

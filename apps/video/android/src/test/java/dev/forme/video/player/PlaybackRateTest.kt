package dev.forme.video.player

import org.junit.Assert.assertEquals
import org.junit.Test

class PlaybackRateTest {
    @Test fun delayedSeekReportUsesTimeAtEachRateAndSkipsPausedTime() {
        val clock = SeekPlaybackClock(2f)
        val progress = PlaybackProgress(0)
        progress.seek(30_000)
        clock.start(100)
        clock.setRate(1f, 2_100)
        clock.pause(3_100)
        clock.start(10_100)
        clock.start(10_500)
        val elapsed = clock.elapsedMediaMs(11_100)
        assertEquals(6_000L, elapsed)
        assertEquals(false, progress.acceptTime(45_000, elapsed))
        assertEquals(true, progress.acceptTime(36_000, elapsed))
        clock.reset()
        assertEquals(0L, clock.elapsedMediaMs(12_000))
    }

    @Test fun stepsThroughRatesAndStopsAtBothEnds() {
        assertEquals(1.25f, stepPlaybackRate(1f, 1))
        assertEquals(0.75f, stepPlaybackRate(1f, -1))
        assertEquals(2f, stepPlaybackRate(1.5f, 1))
        assertEquals(4f, stepPlaybackRate(3f, 1))
        assertEquals(4f, stepPlaybackRate(4f, 1))
        assertEquals(0.25f, stepPlaybackRate(0.5f, -1))
        assertEquals(0.25f, stepPlaybackRate(0.25f, -1))
    }

    @Test fun stepsFromFineRateToTheNearestStepInThatDirection() {
        assertEquals(1.25f, stepPlaybackRate(1.1f, 1))
        assertEquals(1f, stepPlaybackRate(1.1f, -1))
        assertEquals(4f, stepPlaybackRate(3.95f, 1))
    }

    @Test fun fineRateMovesByFiveHundredthsWithoutDriftAndStopsAtBothEnds() {
        var rate = 0.25f
        repeat(75) { rate = finePlaybackRate(rate, 1) }
        assertEquals(4f, rate)
        assertEquals(4f, finePlaybackRate(rate, 1))
        repeat(60) { rate = finePlaybackRate(rate, -1) }
        assertEquals(1f, rate)
        assertEquals(0.25f, finePlaybackRate(0.25f, -1))
        assertEquals(1.35f, finePlaybackRate(1.3612f))
        assertEquals(0.25f, finePlaybackRate(0f))
    }

    @Test fun scaleGivesEachStepTheSameWidthAndReturnsToTheSameRate() {
        assertEquals(0f, ratePosition(0.25f))
        assertEquals(3f, ratePosition(1f))
        assertEquals(6.5f, ratePosition(2.5f))
        assertEquals(8f, ratePosition(4f))
        assertEquals(1f, rateAtPosition(3f))
        assertEquals(0.25f, rateAtPosition(-1f))
        assertEquals(4f, rateAtPosition(9f))
        for (step in 5..80) {
            val rate = finePlaybackRate(step / 20f)
            assertEquals(rate, rateAtPosition(ratePosition(rate)))
        }
    }

    @Test fun formatsRatesForTheSpeedLabel() {
        assertEquals("1.0", formatPlaybackRate(1f))
        assertEquals("2.0", formatPlaybackRate(2f))
        assertEquals("1.5", formatPlaybackRate(1.5f))
        assertEquals("0.75", formatPlaybackRate(0.75f))
        assertEquals("1.25", formatPlaybackRate(1.25f))
        assertEquals("1.1", formatPlaybackRate(finePlaybackRate(1.05f, 1)))
        assertEquals("3.95", formatPlaybackRate(finePlaybackRate(4f, -1)))
    }
}

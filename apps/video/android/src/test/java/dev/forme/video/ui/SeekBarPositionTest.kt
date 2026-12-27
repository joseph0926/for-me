package dev.forme.video.ui

import org.junit.Assert.assertEquals
import org.junit.Test

class SeekBarPositionTest {
    @Test fun longVideoMovesOncePerDisplayedSecond() {
        assertEquals(61_000L, seekBarPosition(61_000, 456_000))
        assertEquals(61_000L, seekBarPosition(61_999, 456_000))
        assertEquals(62_000L, seekBarPosition(62_000, 456_000))
    }

    @Test fun shortVideoMovesInSmallerSteps() {
        assertEquals(5_250L, seekBarPosition(5_499, 60_000))
        assertEquals(5_500L, seekBarPosition(5_500, 60_000))
    }
}

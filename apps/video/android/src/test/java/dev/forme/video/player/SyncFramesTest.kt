package dev.forme.video.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SyncFramesTest {
    private val frames = SyncFrames(48_000, 60_000)

    @Test fun onlyTestedA16UsesSmoothSeeking() {
        assertTrue(useSmoothSeeking("samsung", "SM-A165N"))
        assertFalse(useSmoothSeeking("samsung", "SM-S931N"))
        assertFalse(useSmoothSeeking("samsung", "SM-A166N"))
        assertFalse(useSmoothSeeking("other", "SM-A165N"))
    }

    @Test fun forwardDoesNotReturnToEarlierFrame() {
        assertEquals(60_000L, chooseSyncFrame(52_000, 52_100, 58_110, 456_000, frames))
        assertEquals(60_000L, chooseSyncFrame(52_000, 52_100, 53_000, 456_000, frames))
    }

    @Test fun backwardDoesNotJumpAhead() {
        assertEquals(48_000L, chooseSyncFrame(59_000, 59_100, 58_110, 456_000, frames))
    }

    @Test fun nearestFrameInChosenDirectionWins() {
        val candidates = SyncFrames(84_000, 96_000)
        assertEquals(84_000L, chooseSyncFrame(52_000, 52_100, 88_889, 456_000, candidates))
        assertEquals(96_000L, chooseSyncFrame(52_000, 52_100, 95_045, 456_000, candidates))
    }

    @Test fun oldFrameIsSkippedIfPlaybackPassedItDuringLookup() {
        assertEquals(60_000L, chooseSyncFrame(47_900, 48_020, 49_000, 456_000, frames))
    }

    @Test fun noCandidateKeepsTarget() {
        assertEquals(58_110L, chooseSyncFrame(52_000, 52_100, 58_110, 456_000, SyncFrames()))
        assertEquals(58_110L, chooseSyncFrame(52_000, 52_100, 58_110, 59_000, frames))
    }

    @Test fun respectsEndsAndPlaybackDuringLookup() {
        assertEquals(0L, chooseSyncFrame(52_000, 52_100, 0, 456_000, frames))
        assertEquals(456_000L, chooseSyncFrame(52_000, 52_100, 456_000, 456_000, frames))
        assertEquals(52_300L, chooseSyncFrame(52_000, 52_300, 52_100, 456_000, frames))
    }
}

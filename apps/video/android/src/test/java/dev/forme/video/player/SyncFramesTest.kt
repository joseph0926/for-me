package dev.forme.video.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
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

    @Test fun frameBeyondAllowedErrorKeepsExactTarget() {
        assertEquals(60_000L, chooseSyncFrame(52_000, 52_100, 62_000, 456_000, SyncFrames(60_000, 72_000), maxErrorMs = 5_000))
        assertEquals(66_000L, chooseSyncFrame(56_000, 56_100, 66_000, 456_000, SyncFrames(60_000, 72_000), maxErrorMs = 5_000))
    }

    @Test fun previewStaysBehindTheMovingFinger() {
        assertEquals(132_000L, choosePreviewFrame(125_700, 138_800, shownMs = 120_000, SyncFrames(132_000, 144_000)))
        assertEquals(288_000L, choosePreviewFrame(300_000, 286_000, shownMs = 300_000, SyncFrames(276_000, 288_000)))
    }

    @Test fun firstPreviewFollowsTheFingerAfterJumpingFromPlayback() {
        val around = SyncFrames(120_000, 132_000)
        assertEquals(120_000L, choosePreviewFrame(125_700, 126_500, shownMs = 222_000, around))
        assertEquals(132_000L, choosePreviewFrame(126_500, 125_700, shownMs = 222_000, around))
    }

    @Test fun previewKeepsAnExactPictureWhenTheFingerTrembles() {
        val around = SyncFrames(216_000, 228_000)
        assertNull(choosePreviewFrame(217_300, 217_530, shownMs = 217_300, around))
        assertNull(choosePreviewFrame(217_530, 217_070, shownMs = 217_300, around))
    }

    @Test fun previewDoesNotRequestTheShownFrameAgain() {
        assertNull(choosePreviewFrame(216_500, 217_300, shownMs = 216_000, SyncFrames(216_000, 228_000)))
    }

    @Test fun previewWaitsForAnExactPictureWithoutSyncFrames() {
        assertNull(choosePreviewFrame(200, 100, shownMs = 5_000, SyncFrames()))
    }

    @Test fun respectsEndsAndPlaybackDuringLookup() {
        assertEquals(0L, chooseSyncFrame(52_000, 52_100, 0, 456_000, frames))
        assertEquals(456_000L, chooseSyncFrame(52_000, 52_100, 456_000, 456_000, frames))
        assertEquals(52_300L, chooseSyncFrame(52_000, 52_300, 52_100, 456_000, frames))
    }
}

package dev.forme.video.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SeekTapsTest {
    @Test fun splitsTheScreenIntoSidesAndAWiderCenter() {
        assertEquals(TapZone.Left, tapZone(0f, 320f))
        assertEquals(TapZone.Left, tapZone(99f, 320f))
        assertEquals(TapZone.Center, tapZone(101f, 320f))
        assertEquals(TapZone.Center, tapZone(219f, 320f))
        assertEquals(TapZone.Right, tapZone(221f, 320f))
    }

    @Test fun centerTapActsAtOnceAndSideTapWaitsForASecondTap() {
        assertEquals(TapDecision.Single(0), decideTap(TapZone.Center, flashZone = null, pendingZone = null))
        assertEquals(TapDecision.Single(DOUBLE_TAP_WINDOW_MS), decideTap(TapZone.Right, null, null))
        assertEquals(TapDecision.Seek, decideTap(TapZone.Right, null, pendingZone = TapZone.Right))
    }

    @Test fun tapOnTheOtherSideDoesNotSeek() {
        assertEquals(TapDecision.Single(DOUBLE_TAP_WINDOW_MS), decideTap(TapZone.Left, null, pendingZone = TapZone.Right))
        assertEquals(TapDecision.Single(DOUBLE_TAP_WINDOW_MS), decideTap(TapZone.Left, flashZone = TapZone.Right, null))
        assertEquals(TapDecision.Single(0), decideTap(TapZone.Center, flashZone = TapZone.Right, null))
    }

    @Test fun singleTapOnTheSameSideKeepsSeekingWhileTheFlashShows() {
        assertEquals(TapDecision.Seek, decideTap(TapZone.Left, flashZone = TapZone.Left, null))
    }

    @Test fun flashAddsSecondsOnTheSameSideAndRestartsOnTheOtherSide() {
        val first = nextSeekFlash(null, TapZone.Right, 10_000)
        assertEquals(10, first.totalSeconds)
        val second = nextSeekFlash(first, TapZone.Right, 10_000)
        assertEquals(20, second.totalSeconds)
        assertEquals(30, nextSeekFlash(second, TapZone.Right, 10_000).totalSeconds)
        assertEquals(SeekFlash(TapZone.Left, 10, second.version + 1), nextSeekFlash(second, TapZone.Left, 10_000))
    }

    @Test fun dragAcrossTheWholeWidthMovesNinetySecondsAndStopsAtBothEnds() {
        assertEquals(100_000L, dragSeekAt(10_000, dragPx = 1_000f, widthPx = 1_000f, durationMs = 600_000).targetMs)
        assertEquals(55_000L, dragSeekAt(100_000, dragPx = -500f, widthPx = 1_000f, durationMs = 600_000).targetMs)
        assertEquals(0L, dragSeekAt(20_000, dragPx = -1_000f, widthPx = 1_000f, durationMs = 600_000).targetMs)
        assertEquals(60_000L, dragSeekAt(50_000, dragPx = 1_000f, widthPx = 1_000f, durationMs = 60_000).targetMs)
    }

    @Test fun partialAndRepeatedStepsAtEitherEdgeReplaceTheCountUntilDirectionChanges() {
        for (zone in listOf(TapZone.Left, TapZone.Right)) {
            val first = nextSeekFlash(null, zone, 10_000)
            val edge = nextSeekFlash(first, zone, 9_999)
            assertEquals(null, edge.totalSeconds)
            val repeated = nextSeekFlash(edge, zone, 0)
            assertEquals(null, repeated.totalSeconds)
            assertEquals(edge.version + 1, repeated.version)
            val reverse = if (zone == TapZone.Left) TapZone.Right else TapZone.Left
            assertEquals(10, nextSeekFlash(repeated, reverse, 10_000).totalSeconds)
        }
    }

    @Test fun draggingBackOutsideEitherEdgeReleasesResistanceBeforeTimeChanges() {
        fun drag(px: Float) = dragSeekAt(30_000, px, 900f, 60_000)
        for (direction in listOf(-1f, 1f)) {
            val edge = if (direction < 0) 0L else 60_000L
            val far = drag(direction * 400)
            val near = drag(direction * 310)
            assertEquals(edge, far.targetMs)
            assertEquals(edge, near.targetMs)
            assertTrue(direction * far.resistance > direction * near.resistance)
            assertTrue(direction * near.resistance > 0f)
            assertEquals(0L, drag(direction * 290).excessMs)
        }
    }

    @Test fun orientationFollowsTheVideoShapeOnlyWhenItIsKnown() {
        assertEquals(ScreenOrientation.Landscape, orientationFor(16f / 9))
        assertEquals(ScreenOrientation.Portrait, orientationFor(9f / 16))
        assertEquals(null, orientationFor(1f))
        assertEquals(null, orientationFor(null))
    }
}

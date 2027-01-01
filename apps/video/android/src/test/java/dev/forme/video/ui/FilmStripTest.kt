package dev.forme.video.ui

import dev.forme.video.player.ClipRange
import org.junit.Assert.assertEquals
import org.junit.Test

class FilmStripTest {
    @Test fun longVideosKeepEnoughWidthToPickWithinAFifthOfASecond() {
        assertEquals(6f, stripDpPerSecond(7_200_000))
        assertEquals(32f, stripDpPerSecond(10_000))
        assertEquals(48f, stripDpPerSecond(0))
    }

    @Test fun positionsAndTimesMatchAroundTheCenter() {
        val scale = StripScale(centerMs = 7_000_000f, pxPerMs = 0.02f, widthPx = 1_000f)
        assertEquals(500f, scale.xOf(7_000_000))
        assertEquals(600f, scale.xOf(7_005_000))
        assertEquals(6_975_000L, scale.msAt(0f))
    }

    @Test fun grabsTheNearerHandleAndLeavesTheMiddleFree() {
        assertEquals(ClipEdge.Start, grabbedEdge(80f, 100f, 300f, 40f))
        assertEquals(ClipEdge.End, grabbedEdge(330f, 100f, 300f, 40f))
        assertEquals(null, grabbedEdge(200f, 100f, 300f, 40f))
        assertEquals(null, grabbedEdge(50f, 100f, 300f, 40f))
        assertEquals(ClipEdge.Start, grabbedEdge(101f, 100f, 104f, 40f))
        assertEquals(ClipEdge.End, grabbedEdge(103f, 100f, 104f, 40f))
    }

    @Test fun overlappingClipsAreBrightAsOneRange() {
        val clips = listOf(ClipRange(30, 40), ClipRange(0, 10), ClipRange(5, 20), ClipRange(6, 8), ClipRange(20, 25))
        assertEquals(listOf(ClipRange(0, 25), ClipRange(30, 40)), keptRanges(clips))
    }

    @Test fun limitStretchFollowsTheFingerThenStops() {
        assertEquals(0f, limitStretch(0f, 18f))
        assertEquals(9.1f, limitStretch(20f, 18f), 0.1f)
        assertEquals(18f, limitStretch(200f, 18f), 0.1f)
        assertEquals(-18f, limitStretch(-200f, 18f), 0.1f)
    }
}

package dev.forme.video.ui

import dev.forme.video.player.ClipRange
import org.junit.Assert.assertEquals
import org.junit.Test

class ClipDraftTest {
    private fun draftOf(vararg ranges: Pair<Long, Long>) = ClipDraft().apply {
        ranges.forEach { (startMs, endMs) ->
            start(startMs)
            finish(endMs)
        }
    }

    @Test fun keepsClipsInTheOrderTheyWereChosen() {
        val draft = draftOf(30_000L to 33_000L, 8_000L to 15_000L)
        assertEquals(listOf(ClipRange(30_000, 33_000), ClipRange(8_000, 15_000)), draft.ranges)
        assertEquals(10_000L, draft.lengthMs)
        draft.remove(draft.items.first().id)
        assertEquals(listOf(ClipRange(8_000, 15_000)), draft.ranges)
    }

    @Test fun ignoresAnEndBeforeTheStartAndKeepsWaiting() {
        val draft = ClipDraft()
        draft.finish(5_000)
        draft.start(8_000)
        draft.finish(8_000)
        draft.finish(3_000)
        assertEquals(emptyList<ClipRange>(), draft.ranges)
        assertEquals(8_000L, draft.openStartMs)
        draft.cancelStart()
        assertEquals(false, draft.canFinish(10_000))
    }

    @Test fun markButtonAsksForAnEndUntilThePositionGoesBeforeTheStart() {
        val draft = ClipDraft()
        assertEquals(ClipMark.Start, draft.markAt(8_000))
        draft.start(8_000)
        assertEquals(ClipMark.End, draft.markAt(7_960))
        assertEquals(ClipMark.End, draft.markAt(12_000))
        assertEquals(ClipMark.Start, draft.markAt(4_000))
        draft.finish(12_000)
        assertEquals(ClipMark.Start, draft.markAt(12_000))
    }

    @Test fun movesOnlyTheChosenOneOfTwoEqualClips() {
        val draft = draftOf(8_000L to 15_000L, 8_000L to 15_000L)
        val second = draft.items.last()
        assertEquals(second, draft.selected)
        draft.setEdge(second.id, ClipEdge.End, 20_000)
        draft.setEdge(second.id, ClipEdge.Start, 4_000)
        assertEquals(listOf(ClipRange(8_000, 15_000), ClipRange(4_000, 20_000)), draft.ranges)
    }

    @Test fun edgesStopAtTheVideoEndsAndKeepTheShortestClip() {
        val draft = draftOf(8_000L to 15_000L)
        val id = draft.items.single().id
        assertEquals(0L, draft.limitEdge(id, ClipEdge.Start, -3_000, 60_000))
        assertEquals(14_900L, draft.limitEdge(id, ClipEdge.Start, 40_000, 60_000))
        assertEquals(8_100L, draft.limitEdge(id, ClipEdge.End, 2_000, 60_000))
        assertEquals(60_000L, draft.limitEdge(id, ClipEdge.End, 90_000, 60_000))
        draft.remove(id)
        assertEquals(null, draft.limitEdge(id, ClipEdge.End, 20_000, 60_000))
    }

    @Test fun tappingTheStripSelectsTheLastClipThereOrNothing() {
        val draft = draftOf(8_000L to 15_000L, 12_000L to 20_000L)
        draft.selectAt(9_000)
        assertEquals(ClipRange(8_000, 15_000), draft.selected?.range)
        draft.selectAt(13_000)
        assertEquals(ClipRange(12_000, 20_000), draft.selected?.range)
        draft.selectAt(30_000)
        assertEquals(null, draft.selected)
    }

    @Test fun clipTimeShowsTenths() {
        assertEquals("0:12.3", formatClipTime(12_399))
        assertEquals("1:00:00.0", formatClipTime(3_600_000))
    }
}

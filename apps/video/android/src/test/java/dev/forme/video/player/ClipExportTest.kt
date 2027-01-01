package dev.forme.video.player

import org.junit.Assert.assertEquals
import org.junit.Test

class ClipExportTest {
    private val avc = "video/avc"
    private val aac = "audio/mp4a-latm"

    @Test fun choosesContainerThatHoldsTheVideoAndEveryAudioTrack() {
        assertEquals(ClipContainer.Mp4, chooseClipContainer(avc, emptyList(), 26))
        assertEquals(ClipContainer.Mp4, chooseClipContainer("video/hevc", listOf(aac, aac), 26))
        assertEquals(null, chooseClipContainer(avc, listOf(aac, "audio/ac3"), 36))
        assertEquals(ClipContainer.WebM, chooseClipContainer("video/x-vnd.on2.vp9", listOf("audio/opus"), 29))
        assertEquals(null, chooseClipContainer("video/x-vnd.on2.vp9", listOf("audio/opus"), 28))
        assertEquals(null, chooseClipContainer("video/x-vnd.on2.vp9", listOf("audio/vorbis", "audio/vorbis"), 36))
        assertEquals(null, chooseClipContainer("video/av01", listOf(aac), 33))
        assertEquals(ClipContainer.Mp4, chooseClipContainer("video/av01", listOf(aac), 34))
    }

    // 저장 순서: 0, 300이 먼저 나오고 그 사이 100, 200은 300을 참조한다.
    private val reordered = sequenceOf(0L, 300L, 100L, 200L, 600L, 400L, 500L)

    @Test fun clipEndKeepsOnlyFramesThatCanBeDecoded() {
        assertEquals(ClipEnd(400, 200), findClipEnd(reordered, 400))
        // 600이 없으면 400과 500을 풀 수 없으므로 300까지만 담는다.
        assertEquals(ClipEnd(400, 200), findClipEnd(reordered, 550))
    }

    @Test fun clipEndAtTheEndOfTheFileKeepsLongerAudio() {
        assertEquals(ClipEnd(900, 500), findClipEnd(reordered, 900))
        assertEquals(ClipEnd(700, 500), findClipEnd(reordered, 650))
    }

    @Test fun clipEndHandlesASingleFrameAndAnEmptyRange() {
        assertEquals(ClipEnd(33_333, 0), findClipEnd(sequenceOf(0L, 40_000L), 20_000))
        assertEquals(null, findClipEnd(sequenceOf(50L), 50))
    }
}

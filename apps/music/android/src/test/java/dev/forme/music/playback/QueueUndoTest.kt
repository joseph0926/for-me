package dev.forme.music.playback

import android.content.Context
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class QueueUndoTest {
    private lateinit var player: Player
    private val tracks = listOf("A", "B", "C", "D").map { mediaItemOf("file:///$it", it, null) }

    @Before fun setUp() {
        // 매번 첫 항목을 끝으로 보내는 추첨. 다시 섞이면 순서가 달라져 드러난다.
        val random = object : kotlin.random.Random() { override fun nextBits(bitCount: Int) = 0 }
        player = QueuePlayer(ExoPlayer.Builder(ApplicationProvider.getApplicationContext<Context>()).build(), random)
    }

    @After fun tearDown() = player.release()

    private fun names() = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaMetadata.title }

    @Test fun removedTrackReturnsToItsPlaceEvenAfterPlaybackMovedOn() {
        player.setMediaItems(tracks, 0, 0)
        player.addMediaItem(mediaItemOf("file:///N", "N", null).forNextPlayback())
        assertEquals(listOf("A", "N", "B", "C", "D"), names())

        val removed = requireNotNull(player.removeForUndo(1))
        player.seekTo(2, 1200)
        assertTrue(player.restore(removed))

        assertEquals(listOf("A", "N", "B", "C", "D"), names())
        assertEquals("C", player.currentMediaItem?.mediaMetadata?.title)
        assertEquals(1200L, player.currentPosition)
    }

    @Test fun clearedShuffledQueueReturnsWithoutShufflingAgain() {
        player.setMediaItems(listOf(tracks.first().forShuffledPlayback()) + tracks.drop(1), 0, 0)
        // 셔플 요청이 붙은 곡이 맨 앞에 오게 해, 되돌릴 때 요청이 되살아나는지 본다.
        val requested = names().indexOf("A")
        player.moveMediaItem(requested, 0)
        val order = names()
        player.seekTo(2, 3400)
        player.pause()

        val cleared = requireNotNull(player.clearForUndo())
        assertEquals(0, player.mediaItemCount)
        assertTrue(player.restore(cleared))

        assertEquals(order, names())
        assertEquals(2, player.currentMediaItemIndex)
        assertEquals(3400L, player.currentPosition)
        assertEquals(true, player.shuffleModeEnabled)
        assertEquals(false, player.playWhenReady)
    }

    @Test fun undoLeavesAQueueChangedInTheMeantimeAlone() {
        player.setMediaItems(tracks, 0, 0)
        val removed = requireNotNull(player.removeForUndo(3))
        player.moveMediaItem(1, 2)
        assertFalse(player.restore(removed))
        assertEquals(listOf("A", "C", "B"), names())

        val cleared = requireNotNull(player.clearForUndo())
        player.setMediaItem(tracks.last())
        assertFalse(player.restore(cleared))
        assertEquals(listOf("D"), names())
    }
}

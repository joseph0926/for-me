package dev.forme.music.playback

import android.content.Context
import android.os.Bundle
import android.os.Looper
import androidx.media3.common.Player
import androidx.media3.session.MediaSession
import dev.forme.music.data.MusicDatabase
import dev.forme.music.data.QueueItemRecord
import kotlinx.coroutines.runBlocking
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PlayNextTest {
    @Test fun userQueueWinsWhenPlaybackStartsBeforeRestoreFinishes() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = QueueStore(MusicDatabase.get(context).queue())
        store.saveQueue(QueueSnapshot(listOf(QueueItemRecord(0, "file:///old", "old", null)), 0, 200, false, 0))
        runBlocking { store.restore() }

        val service = Robolectric.buildService(PlaybackService::class.java).create()
        try {
            val controller = MediaSession.ControllerInfo.createTestOnlyControllerInfo(
                context.packageName, 1, 1, 1, 1, true, Bundle.EMPTY, false,
            )
            val player = requireNotNull(service.get().onGetSession(controller)).player
            player.setMediaItem(mediaItemOf("file:///new", "new", null), 750)
            val deadline = System.nanoTime() + 3_000_000_000L
            var saved: QueueSnapshot?
            do {
                shadowOf(Looper.getMainLooper()).idle()
                saved = runBlocking { store.restore() }
            } while (saved?.items?.singleOrNull()?.name != "new" && System.nanoTime() < deadline)
            assertEquals("new", saved?.items?.singleOrNull()?.name)
            assertEquals(750L, saved?.positionMs)
        } finally {
            service.destroy()
        }
    }

    @Test fun enablingStartsANewPassAndDisablingKeepsItsExactPlace() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val engine = ExoPlayer.Builder(context).build()
        // 매번 첫 항목을 끝으로 보내는 추첨으로 같은 곡 재시작과 이미 지난 곡의 재등장을 확인한다.
        val random = object : kotlin.random.Random() { override fun nextBits(bitCount: Int) = 0 }
        val player = QueuePlayer(engine, random)
        val tracks = listOf("A", "B", "C", "D", "E").map { mediaItemOf("file:///$it", it, null) }
        fun names() = (0 until player.mediaItemCount).map { player.getMediaItemAt(it).mediaMetadata.title }
        try {
            player.setMediaItems(tracks, 1, 4500)
            player.shuffleModeEnabled = true
            assertEquals(listOf("B", "C", "D", "E", "A"), names())
            assertEquals(0, player.currentMediaItemIndex)
            assertEquals(0L, player.currentPosition)
            assertEquals(true, player.playWhenReady)

            player.seekTo(1, 3200)
            player.pause()
            player.addMediaItem(tracks.last().forNextPlayback())
            assertEquals(listOf("B", "C", "E", "D", "E", "A"), names())
            player.shuffleModeEnabled = false
            assertEquals(false, player.playWhenReady)
            assertEquals(3200L, player.currentPosition)
            assertEquals(1, player.currentMediaItemIndex)
            assertEquals(listOf("B", "C", "E", "D", "E", "A"), names())
            assertEquals(2, player.nextMediaItemIndex)

            player.shuffleModeEnabled = true
            assertEquals(listOf("C", "E", "D", "E", "A", "B"), names())
            assertEquals(0, player.currentMediaItemIndex)
            assertEquals(0L, player.currentPosition)
            assertEquals(true, player.playWhenReady)

            player.setMediaItems(listOf(tracks[0].forShuffledPlayback()) + tracks.drop(1), 0, 0)
            assertEquals(listOf("B", "C", "D", "E", "A"), names())
            assertEquals(0, player.currentMediaItemIndex)
            assertEquals(1, engine.currentTimeline.getNextWindowIndex(0, Player.REPEAT_MODE_OFF, true))
        } finally {
            player.release()
        }
    }

    @Test fun explicitNextPreservesShuffledRemainderAndCurrentPosition() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val engine = ExoPlayer.Builder(context).build()
        val player = QueuePlayer(engine)
        try {
            val originals = listOf("C", "B", "D", "A").map { mediaItemOf("file:///$it", it, null) }
            engine.setMediaItems(originals, 1, 5000)
            engine.shuffleModeEnabled = true
            player.addMediaItems(listOf("X", "Y").map { mediaItemOf("file:///$it", it, null).forNextPlayback() })

            val actual = (0 until engine.mediaItemCount).map { engine.getMediaItemAt(it).mediaMetadata.title }
            assertEquals(listOf("C", "B", "X", "Y", "D", "A"), actual)
            assertEquals("B", engine.currentMediaItem?.mediaMetadata?.title)
            assertEquals(5000L, engine.currentPosition)
            assertEquals(true, engine.shuffleModeEnabled)
        } finally {
            player.release()
        }
    }
}

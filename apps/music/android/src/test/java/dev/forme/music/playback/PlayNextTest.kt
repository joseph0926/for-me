package dev.forme.music.playback

import android.content.Context
import android.os.Bundle
import android.os.Looper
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

    @Test fun explicitNextPreservesShuffledRemainderAndCurrentPosition() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val engine = ExoPlayer.Builder(context).build()
        val player = QueuePlayer(engine)
        try {
            val originals = listOf("A", "B", "C", "D").map { mediaItemOf("file:///$it", it, null) }
            engine.setMediaItems(originals, 1, 5000)
            engine.applyShuffleIndices(listOf(2, 1, 3, 0))
            engine.shuffleModeEnabled = true
            player.addMediaItems(listOf("X", "Y").map { mediaItemOf("file:///$it", it, null).forNextPlayback() })

            val actual = engine.currentTimeline.shuffleIndices().map { engine.getMediaItemAt(it).mediaMetadata.title }
            assertEquals(listOf("C", "B", "X", "Y", "D", "A"), actual)
            assertEquals("B", engine.currentMediaItem?.mediaMetadata?.title)
            assertEquals(5000L, engine.currentPosition)
            assertEquals(true, engine.shuffleModeEnabled)
        } finally {
            player.release()
        }
    }
}

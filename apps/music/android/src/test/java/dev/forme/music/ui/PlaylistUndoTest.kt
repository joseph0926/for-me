package dev.forme.music.ui

import android.app.Application
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import dev.forme.music.data.MusicDatabase
import dev.forme.music.data.PlaylistRecord
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PlaylistUndoTest {
    private val application = ApplicationProvider.getApplicationContext<Application>()
    private val playlists = MusicDatabase.get(application).playlists()
    private val viewModel = MusicViewModel(application, SavedStateHandle())

    private fun playlistOf(vararg names: String) = runBlocking {
        playlists.create(PlaylistRecord(name = "출근", createdAtMs = 1)).also { id ->
            playlists.replaceTracks(id, names.map { "content://$it" to it })
        }
    }

    private fun names(id: Long) = runBlocking { playlists.currentTracks(id).map { it.name } }

    private fun awaitNotice(): Notice {
        val deadline = System.nanoTime() + 5_000_000_000L
        while (System.nanoTime() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            runBlocking { withTimeoutOrNull(20) { viewModel.notices.first() } }?.let { return it }
        }
        error("안내가 오지 않음")
    }

    private fun awaitNames(id: Long, expected: List<String>) {
        val deadline = System.nanoTime() + 5_000_000_000L
        while (names(id) != expected && System.nanoTime() < deadline) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(10)
        }
        assertEquals(expected, names(id))
    }

    @Test fun removedTrackReturnsToItsPlace() {
        val id = playlistOf("가", "나", "가", "다")
        viewModel.removeFromPlaylist(id, 2)
        val notice = awaitNotice()
        awaitNames(id, listOf("가", "나", "다"))
        requireNotNull(notice.undo).invoke()
        awaitNames(id, listOf("가", "나", "가", "다"))
    }

    @Test fun undoLeavesAPlaylistChangedInTheMeantimeAlone() {
        val id = playlistOf("가", "나", "다")
        viewModel.removeFromPlaylist(id, 0)
        val undo = requireNotNull(awaitNotice().undo)
        awaitNames(id, listOf("나", "다"))
        viewModel.moveInPlaylist(id, 0, 1)
        awaitNames(id, listOf("다", "나"))
        undo()
        assertEquals("그 사이 재생 목록이 바뀌어 되돌리지 못했습니다.", awaitNotice().text)
        assertEquals(listOf("다", "나"), names(id))
    }
}

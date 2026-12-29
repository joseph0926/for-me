package dev.forme.video

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.core.net.toUri
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModelProvider
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class OpenVideoActivityTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    private fun viewIntent(uri: String, type: String) =
        Intent(Intent.ACTION_VIEW).setDataAndType(uri.toUri(), type).setPackage(context.packageName)

    private fun handlers(intent: Intent) =
        context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY).map { it.activityInfo.name }

    @Test fun otherAppsCanOpenVideoDocumentsButNotEveryUnknownFileOrPlainPath() {
        val player = OpenVideoActivity::class.java.name
        assertEquals(listOf(player), handlers(viewIntent("content://files/document/1", "video/mp4")))
        assertEquals(listOf(player), handlers(viewIntent("content://files/document/2", "application/x-matroska")))
        assertEquals(emptyList<String>(), handlers(viewIntent("content://files/document/3", "application/octet-stream")))
        assertEquals(emptyList<String>(), handlers(viewIntent("file:///sdcard/Movies/a.mp4", "video/mp4")))
    }

    @Test fun onlyViewRequestsWithAnAddressOpenAVideo() {
        val uri = "content://files/document/1".toUri()
        assertEquals(uri, videoUriFrom(Intent(Intent.ACTION_VIEW, uri)))
        assertNull(videoUriFrom(Intent(Intent.ACTION_VIEW)))
        assertNull(videoUriFrom(Intent(Intent.ACTION_SEND).setData(uri)))
    }

    @Test fun videoFromAnotherAppPlaysItsOwnAddressAndKeepsAccessWhenAllowed() {
        val model = VideoViewModel(ApplicationProvider.getApplicationContext(), SavedStateHandle())
        val uri = Uri.parse("content://files/document/1")

        model.openFromOtherApp(uri)

        val selection = checkNotNull(model.selection.value)
        assertEquals(uri, selection.uri)
        assertEquals(uri, selection.accessUri)
        assertNull(selection.queue)
        assertNull(model.notice.value)
        assertEquals(listOf(uri), context.contentResolver.persistedUriPermissions.map { it.uri })
    }

    private fun saveScreen(state: Bundle? = null, action: (VideoViewModel) -> Unit): Bundle {
        val controller = Robolectric.buildActivity(ComponentActivity::class.java).create(state).start().resume()
        val model = ViewModelProvider(controller.get())[VideoViewModel::class.java]
        action(model)
        val result = Bundle()
        controller.pause().stop().saveInstanceState(result).destroy()
        return result
    }

    @Test fun restoredPauseBelongsToTheScreenEvenAfterAnotherRecreation() {
        val uri = "content://files/document/1".toUri()
        val paused = saveScreen { model ->
            model.openFromOtherApp(uri)
            checkNotNull(model.selection.value).wantsToPlay = false
        }
        val again = saveScreen(paused) { model ->
            val current = checkNotNull(model.selection.value)
            assertEquals(uri, current.uri)
            assertFalse(current.wantsToPlay)
        }
        saveScreen(again) { model ->
            assertFalse(checkNotNull(model.selection.value).wantsToPlay)
            model.openFromOtherApp(uri)
            assertTrue(checkNotNull(model.selection.value).wantsToPlay)
        }
    }

    @Test fun resumingBeforeLeavingClearsTheSavedPause() {
        val uri = "content://files/document/3".toUri()
        val paused = saveScreen { model ->
            model.openFromOtherApp(uri)
            checkNotNull(model.selection.value).wantsToPlay = false
        }
        val playing = saveScreen(paused) { model ->
            checkNotNull(model.selection.value).wantsToPlay = true
        }
        saveScreen(playing) { model -> assertNull(model.selection.value) }
    }

    @Test fun closingTheVideoDropsThePauseAndSelectingItAgainPlays() {
        val uri = "content://files/document/2".toUri()
        val paused = saveScreen { model ->
            model.select(uri, fromPicker = false)
            checkNotNull(model.selection.value).wantsToPlay = false
        }
        val closed = saveScreen(paused) { model ->
            assertFalse(checkNotNull(model.selection.value).wantsToPlay)
            model.closeVideo()
        }
        saveScreen(closed) { model ->
            assertNull(model.selection.value)
            model.select(uri, fromPicker = false)
            assertTrue(checkNotNull(model.selection.value).wantsToPlay)
        }
    }
}

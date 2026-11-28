package dev.forme.music.data

import android.content.Context
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import dev.forme.music.ui.SelectionDraft
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SelectionDraftTest {
    @Test fun largeSelectionRestoresInOrderFromSmallSavedState() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val state = SavedStateHandle()
        val draft = SelectionDraft(context, state)
        val addresses = List(16000) { "content://media/external/audio/media/${16000 - it}" }
        draft.uris = addresses
        val saved = state.keys().associateWith { state.get<Any>(it) }
        assertTrue(saved.values.single() is String && saved.values.single().toString().length < 100)
        val restored = SelectionDraft(context, SavedStateHandle(saved))
        assertEquals(addresses, restored.uris)
        restored.clear()
        assertNull(SelectionDraft(context, SavedStateHandle(saved)).uris)
    }
}

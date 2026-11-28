package dev.forme.music.ui

import android.content.Context
import androidx.core.content.edit
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.SavedStateHandle
import org.json.JSONArray
import java.util.UUID

/** 화면 상태에는 보관 키만 넣는다. 선택한 주소는 고른 순서대로 앱 전용 저장소에 둔다. */
class SelectionDraft(context: Context, savedState: SavedStateHandle) {
    private val preferences = context.getSharedPreferences("selection_drafts", Context.MODE_PRIVATE)
    private val key = savedState.get<String>("selection_key") ?: UUID.randomUUID().toString().also {
        savedState["selection_key"] = it
    }
    private var current by mutableStateOf(preferences.getString(key, null)?.let { saved ->
        val values = JSONArray(saved)
        List(values.length()) { values.getString(it) }
    })

    var uris: List<String>?
        get() = current
        set(value) {
            current = value
            preferences.edit {
                if (value == null) remove(key) else putString(key, JSONArray(value).toString())
            }
        }

    fun clear() {
        preferences.edit { remove(key) }
    }
}

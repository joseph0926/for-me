package dev.forme.video.data

import android.content.Context
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import androidx.core.net.toUri
import dev.forme.video.player.forgetVideoSubtitles
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal data class RemovalItem(val keys: Set<String>, val media: Uri? = null, val probe: Uri? = media)

/** 시스템 확인 창을 띄우기 전에 정확한 대상만 저장한다. 화면 재생성 때 파일 이름으로 대상을 다시 찾지 않는다. */
internal class RemovalHistory(
    private val context: Context,
    private val repository: PlaybackRepository,
    private val folders: VideoFolders,
) {
    private val prefs = context.getSharedPreferences("video_removals", Context.MODE_PRIVATE)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val lock = Mutex()
    val hidden = MutableStateFlow(emptySet<String>())
    var revision by mutableIntStateOf(0)
        private set
    val cleanupFailed = MutableStateFlow(false)

    init {
        updateHidden()
        prefs.all.keys.forEach { id ->
            val operation = read(id) ?: return@forEach
            when {
                operation.optBoolean("restoring") -> recoverRestore(id)
                operation.has("until") -> schedule(id)
                System.currentTimeMillis() - operation.optLong("created") > 86_400_000 -> discard(id)
            }
        }
    }

    private fun read(id: String) = prefs.getString(id, null)?.let(::JSONObject)
    // 시스템 창에서 앱이 사라져도 확인한 대상과 결과가 일치하도록 쓰기 성공을 확인한다.
    @Suppress("UseKtx")
    private fun write(id: String, value: JSONObject) {
        check(prefs.edit().putString(id, value.toString()).commit())
    }

    private fun encode(items: List<RemovalItem>) = JSONArray().apply {
        items.forEach { item ->
            put(JSONObject().put("keys", JSONArray(item.keys))
                .put("media", item.media?.toString()).put("probe", item.probe?.toString()))
        }
    }

    fun items(id: String): List<RemovalItem> {
        val array = read(id)?.optJSONArray("items") ?: return emptyList()
        return List(array.length()) { index ->
            val entry = array.getJSONObject(index)
            RemovalItem(entry.getJSONArray("keys").strings().toSet(), entry.optString("media").takeIf(String::isNotEmpty)?.toUri(),
                entry.optString("probe").takeIf(String::isNotEmpty)?.toUri())
        }
    }

    fun prepare(items: List<RemovalItem>): String {
        val id = UUID.randomUUID().toString()
        write(id, JSONObject().put("items", encode(items)).put("created", System.currentTimeMillis()))
        return id
    }

    fun discard(id: String) {
        prefs.edit { remove(id) }
        updateHidden()
    }

    fun removed(id: String, allowUndo: Boolean, completed: List<RemovalItem> = items(id)) {
        val operation = read(id) ?: return
        completed.flatMap { it.keys }.forEach(repository::invalidate)
        operation.put("items", encode(completed))
        write(id, operation.put("until", System.currentTimeMillis() + if (allowUndo) 5000 else 0))
        updateHidden()
        revision++
        schedule(id)
    }

    fun beginRestore(id: String): Boolean {
        val op = read(id) ?: return false
        if (op.optLong("until") <= System.currentTimeMillis()) return false
        write(id, op.put("restoring", true))
        return true
    }

    fun restored(id: String, success: Boolean) {
        if (success) {
            discard(id)
            revision++
        } else {
            val op = read(id) ?: return
            op.remove("restoring")
            write(id, op)
            schedule(id)
        }
    }

    fun finishRestore(id: String, stillTrashed: List<RemovalItem>) {
        if (stillTrashed.isEmpty()) {
            restored(id, true)
            return
        }
        val op = read(id) ?: return
        write(id, op.put("items", encode(stillTrashed)))
        updateHidden()
        revision++
        restored(id, false)
    }

    // 복원 확인 창에서 프로세스가 끝났으면 시스템 결과가 먼저 돌아올 시간을 준다.
    private fun recoverRestore(id: String) {
        scope.launch {
            delay(60_000)
            if (read(id)?.optBoolean("restoring") != true) return@launch
            val deletion = VideoDeletion(context)
            val stillTrashed = kotlinx.coroutines.withContext(Dispatchers.IO) {
                items(id).filter { item -> item.probe?.let(deletion::isTrashed) == true }
            }
            if (read(id)?.optBoolean("restoring") != true) return@launch
            finishRestore(id, stillTrashed)
        }
    }

    private fun updateHidden() {
        hidden.value = prefs.all.keys.filter { read(it)?.has("until") == true }
            .flatMap { id -> items(id).flatMap { it.keys } }.toSet()
    }

    private fun schedule(id: String) {
        scope.launch {
            val until = read(id)?.optLong("until") ?: return@launch
            delay((until - System.currentTimeMillis()).coerceAtLeast(0))
            lock.withLock {
                val op = read(id) ?: return@withLock
                if (op.optBoolean("restoring")) return@withLock
                try {
                    for (key in items(id).flatMap { it.keys }.distinct()) {
                        repository.remove(key)
                        forgetVideoSubtitles(context, key)
                        folders.forgetVideo(key.toUri())
                    }
                    discard(id)
                    cleanupFailed.value = false
                } catch (_: android.database.sqlite.SQLiteException) {
                    // 다음 실행에서 완료한 파일의 기록 정리를 이어 간다.
                    cleanupFailed.value = true
                }
            }
        }
    }
}

private fun JSONArray.strings(): List<String> = List(length()) { getString(it) }

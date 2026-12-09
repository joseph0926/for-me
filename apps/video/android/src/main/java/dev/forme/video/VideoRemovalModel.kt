package dev.forme.video

import android.app.Application
import android.app.PendingIntent
import android.os.Build
import android.provider.MediaStore
import androidx.activity.result.IntentSenderRequest
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.net.toUri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import dev.forme.video.data.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// Android 16을 대상으로 하는 시스템 휴지통 요청 한 건의 최대 파일 수다.
internal const val MAX_TRASH_FILES = 2000

internal class VideoRemovalModel(app: Application, private val saved: SavedStateHandle) : AndroidViewModel(app) {
    private val application = app as VideoApplication
    private val deletion = VideoDeletion(app)
    private val history = application.removals
    val revision get() = history.revision
    var options by mutableStateOf<List<DeleteCheck>>(emptyList())
        private set
    var busy by mutableStateOf(false)
        private set
    var message by mutableStateOf<String?>(null)
        private set
    var undo by mutableStateOf<String?>(null)
        private set

    val waiting: Boolean get() = saved.get<String>("operation") != null
    private var lastCheck = 0L

    private fun checkVideo(video: DeleteVideo): DeleteCheck {
        val checked = deletion.inspect(video)
        if (checked.method != DeleteMethod.Unavailable || video.key == video.access.toString()) return checked
        return deletion.inspect(video.copy(access = video.key.toUri()))
    }

    suspend fun inspect(videos: List<DeleteVideo>) = withContext(Dispatchers.IO) {
        videos.map(::checkVideo)
    }

    fun forRecord(record: PlaybackRecord) = record.deleteVideo(application.folders)
    fun request(videos: List<DeleteVideo>) {
        if (busy || waiting || videos.isEmpty()) return
        val check = ++lastCheck
        viewModelScope.launch {
            val found = inspect(videos)
            if (check == lastCheck) options = found
        }
    }

    fun dismiss() {
        lastCheck++
        options = emptyList()
    }

    fun clearMessage() { message = null }

    private suspend fun trashItems(group: List<DeleteCheck>): List<RemovalItem> {
        val keys = group.groupBy { it.identity }.mapValues { (_, copies) -> copies.mapTo(mutableSetOf()) { it.video.key } }
        val selected = keys.values.flatten().toSet()
        val known = application.repository.addresses()
        withContext(Dispatchers.IO) {
            for (key in known) {
                if (key in selected) continue
                val uri = key.toUri()
                val candidate = checkVideo(DeleteVideo(key, application.folders.folderAddress(uri) ?: uri, ""))
                if (candidate.method == DeleteMethod.Trash) keys[candidate.identity]?.add(key)
            }
        }
        return group.distinctBy { it.identity }.map { RemovalItem(keys.getValue(it.identity), it.address, it.probe) }
    }

    fun forget(check: DeleteCheck) {
        if (busy || waiting || options.singleOrNull() != check || check.method != DeleteMethod.Unavailable) return
        val id = history.prepare(listOf(RemovalItem(setOf(check.video.key))))
        history.removed(id, false)
        dismiss()
        message = "재생 기록을 지웠습니다."
    }

    suspend fun hasRecord(video: DeleteVideo): Boolean = try {
        application.repository.find(video.key) != null
    } catch (_: android.database.sqlite.SQLiteException) {
        message = "재생 기록을 읽을 수 없습니다."
        false
    }

    fun execute(method: DeleteMethod, launch: (IntentSenderRequest) -> Unit) {
        if (busy || waiting || options.isEmpty() || options.any { it.method == DeleteMethod.Unavailable }) return
        val original = options
        busy = true
        viewModelScope.launch {
            try {
                val current = inspect(original.map { it.video })
                if (current != original) {
                    options = current
                    message = "파일 상태가 바뀌었습니다. 선택을 확인하세요."
                    return@launch
                }
                val group = current.filter { it.method == method }
                if (group.isEmpty()) return@launch
                when (method) {
                    DeleteMethod.Trash -> {
                        if (Build.VERSION.SDK_INT < 30) return@launch
                        val batch = group.distinctBy { it.identity }.take(MAX_TRASH_FILES)
                        val identities = batch.mapTo(mutableSetOf()) { it.identity }
                        val media = batch.map { it.address }
                        val request = MediaStore.createTrashRequest(application.contentResolver, media, true)
                        val id = history.prepare(trashItems(group.filter { it.identity in identities }))
                        openSystem(id, false, request, launch)
                    }
                    DeleteMethod.Permanent -> {
                        var count = 0
                        for (item in group.distinctBy { it.identity }) {
                            val keys = group.filter { it.identity == item.identity }.mapTo(mutableSetOf()) { it.video.key }
                            val id = history.prepare(listOf(RemovalItem(keys)))
                            val deleted = withContext(Dispatchers.IO) { deletion.permanentlyDelete(item) }
                            if (!deleted) {
                                history.discard(id)
                                break
                            }
                            history.removed(id, false)
                            count++
                        }
                        message = if (count == group.distinctBy { it.identity }.size) "영상을 영구 삭제했습니다."
                            else "${count}편 삭제했습니다. 나머지 파일과 기록은 유지했습니다."
                        dismiss()
                    }
                    DeleteMethod.Unavailable -> Unit
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: RuntimeException) {
                message = "삭제를 완료할 수 없습니다. 파일과 권한을 확인하세요."
                dismiss()
            } finally {
                busy = false
            }
        }
    }

    private fun openSystem(id: String, restoring: Boolean, request: PendingIntent, launch: (IntentSenderRequest) -> Unit) {
        saved["operation"] = id
        saved["restoring"] = restoring
        try {
            launch(IntentSenderRequest.Builder(request.intentSender).build())
        } catch (error: RuntimeException) {
            systemResult(false)
            throw error
        }
    }

    fun systemResult(success: Boolean) {
        val id = saved.remove<String>("operation") ?: return
        val restoring = saved.remove<Boolean>("restoring") == true
        if (restoring) {
            if (!success) {
                history.restored(id, false)
                message = "복원을 취소했습니다."
            } else {
                busy = true
                viewModelScope.launch {
                    try {
                        val items = history.items(id)
                        val states = withContext(Dispatchers.IO) { items.associateWith { it.probe?.let(deletion::isTrashed) } }
                        history.finishRestore(id, states.filterValues { it == true }.keys.toList())
                        message = if (states.values.all { it == false }) "영상을 복원했습니다."
                            else "일부 영상의 복원을 확인할 수 없습니다."
                    } finally {
                        busy = false
                    }
                }
            }
        } else if (success) {
            val items = history.items(id)
            busy = true
            viewModelScope.launch {
                try {
                    val completed = withContext(Dispatchers.IO) {
                        items.filter { item -> item.probe?.let(deletion::isTrashed) == true }
                    }
                    if (completed.isEmpty()) {
                        history.discard(id)
                        message = "휴지통 이동을 확인할 수 없어 기록을 유지했습니다."
                    } else {
                        val restore = restoreRequest(completed)
                        history.removed(id, restore != null, completed)
                        message = if (completed.size == items.size) "영상을 휴지통으로 보냈습니다."
                            else "${completed.size}편을 휴지통으로 보냈습니다. 확인하지 못한 영상의 기록은 유지했습니다."
                        if (restore != null) offerUndo(id, restore)
                    }
                } finally {
                    busy = false
                }
            }
        } else {
            history.discard(id)
            message = "삭제를 취소했습니다."
        }
        dismiss()
    }

    private var undoRequest: PendingIntent? = null

    private fun restoreRequest(items: List<RemovalItem>): PendingIntent? {
        if (Build.VERSION.SDK_INT < 30) return null
        return try {
            MediaStore.createTrashRequest(application.contentResolver, items.mapNotNull { it.media }, false)
        } catch (_: RuntimeException) {
            null
        }
    }

    private fun offerUndo(id: String, request: PendingIntent) {
        undoRequest = request
        undo = id
        viewModelScope.launch {
            delay(5000)
            if (undo == id) {
                undo = null
                undoRequest = null
                clearMessage()
            }
        }
    }

    fun restore(launch: (IntentSenderRequest) -> Unit) {
        val id = undo ?: return
        val request = undoRequest ?: return
        if (waiting) return
        undo = null
        undoRequest = null
        try {
            if (history.beginRestore(id)) openSystem(id, true, request, launch)
        } catch (_: RuntimeException) {
            message = "복원 요청을 열 수 없습니다."
        }
    }
}

package dev.forme.video.ui

import kotlinx.coroutines.delay
import androidx.compose.ui.semantics.Role
import androidx.activity.result.IntentSenderRequest
import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import dev.forme.video.R
import dev.forme.video.MAX_TRASH_FILES
import dev.forme.video.VideoRemovalModel
import dev.forme.video.data.*

@Composable
internal fun DeleteButton(title: String, click: () -> Unit) {
    VideoIconButton(click, Modifier.size(48.dp)) {
        Icon(painterResource(R.drawable.ic_delete_video), "$title 삭제")
    }
}

internal class VideoChecks {
    var selecting by mutableStateOf(false)
    var keys by mutableStateOf(emptySet<String>())
    fun toggle(key: String) {
        keys = if (key in keys) keys - key else keys + key
    }
    fun clear() {
        keys = emptySet()
        selecting = false
    }
}

@Composable
internal fun SelectionBar(state: VideoChecks, visible: List<DeleteVideo>, model: VideoRemovalModel) {
    val selected = visible.filter { it.key in state.keys }
    val checked by produceState<List<DeleteCheck>?>(null, selected, model.revision) {
        value = null
        value = model.inspect(selected)
    }
    val blocked = checked?.count { it.method == DeleteMethod.Unavailable } ?: 0
    BackHandler(enabled = state.selecting) { state.clear() }
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (state.selecting) {
                TextButton(onClick = {
                    state.keys = if (selected.size == visible.size) emptySet() else visible.mapTo(mutableSetOf()) { it.key }
                }) { Text(if (selected.isNotEmpty() && selected.size == visible.size) "전체 해제" else "전체 선택") }
                TextButton(onClick = state::clear) { Text("취소") }
                Spacer(Modifier.weight(1f))
                TextButton(enabled = selected.isNotEmpty() && checked?.map { it.video.key } == selected.map { it.key } &&
                    blocked == 0, onClick = { model.request(selected) }) { Text("${selected.size}편 삭제") }
            } else if (visible.isNotEmpty()) {
                TextButton(onClick = { state.selecting = true }) { Text("선택") }
            }
        }
        if (blocked > 0) Text("권한이나 저장 위치를 확인할 수 없는 영상 ${blocked}편이 있습니다.")
    }
}

@Composable
internal fun RemovalDialogs(model: VideoRemovalModel) {
    val system = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) {
        model.systemResult(it.resultCode == Activity.RESULT_OK)
    }
    val launch: (IntentSenderRequest) -> Unit = { system.launch(it) }
    val options = model.options
    var permanent by remember(options) { mutableStateOf(false) }
    if (options.isNotEmpty()) {
        val blocked = options.filter { it.method == DeleteMethod.Unavailable }
        val trash = options.filter { it.method == DeleteMethod.Trash }.distinctBy { it.identity }
        val files = options.filter { it.method == DeleteMethod.Permanent }.distinctBy { it.identity }
        val single = options.singleOrNull()
        val hasRecord by produceState(false, single) {
            value = single?.let { model.hasRecord(it.video) } ?: false
        }
        val permanentOnly = files.isNotEmpty() && trash.isEmpty() && blocked.isEmpty()
        val confirming = permanent || permanentOnly
        if (trash.size in 1..MAX_TRASH_FILES && files.isEmpty() && blocked.isEmpty()) {
            LaunchedEffect(options) { model.execute(DeleteMethod.Trash, launch) }
        } else AlertDialog(onDismissRequest = { if (!model.busy && !model.waiting) model.dismiss() },
            title = { Text(when {
                blocked.isNotEmpty() -> "파일을 삭제할 수 없습니다"
                confirming -> "영구 삭제할까요?"
                else -> "영상 삭제"
            }) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    if (blocked.isNotEmpty()) {
                        Text("삭제 권한이나 저장 위치를 확인할 수 없습니다.")
                        blocked.forEach { Text(it.video.title) }
                    } else {
                        (if (confirming) files else options).forEach { Text(it.video.title) }
                        if (confirming) Text("삭제하면 복구할 수 없습니다.")
                        if (trash.size > MAX_TRASH_FILES) Text("한 번에 ${MAX_TRASH_FILES}편까지 휴지통으로 보낼 수 있습니다.")
                    }
                }
            },
            confirmButton = {
                Column(horizontalAlignment = Alignment.End) {
                    val enabled = !model.busy && !model.waiting
                    if (blocked.isEmpty()) {
                        if (trash.isNotEmpty() && !confirming) TextButton(enabled = enabled,
                            onClick = { model.execute(DeleteMethod.Trash, launch) }) { Text("${trash.size.coerceAtMost(MAX_TRASH_FILES)}편 휴지통으로 보내기") }
                        if (files.isNotEmpty()) TextButton(enabled = enabled, onClick = {
                            if (confirming) model.execute(DeleteMethod.Permanent, launch) else permanent = true
                        }) { Text("${files.size}편 영구 삭제") }
                    } else if (single != null && hasRecord) {
                        TextButton(enabled = enabled, onClick = { model.forget(single) }) { Text("기록만 지우기") }
                    }
                }
            },
            dismissButton = { TextButton(enabled = !model.busy && !model.waiting, onClick = model::dismiss) { Text("닫기") } })
    }
    model.message?.let { message ->
        LaunchedEffect(message) {
            delay(5000)
            if (model.undo == null) model.clearMessage()
        }
        Snackbar(modifier = Modifier.safeDrawingPadding().padding(12.dp), action = {
            if (model.undo != null) TextButton(onClick = { model.restore(launch) }) { Text("되돌리기") }
        }) { Text(message) }
    }
}

@Composable
internal fun CheckVideoRow(title: String, checked: Boolean, click: () -> Unit) {
    Row(Modifier.fillMaxWidth().toggleable(checked, role = Role.Checkbox) { click() }
        .heightIn(min = 56.dp).padding(horizontal = 24.dp), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked, onCheckedChange = null)
        Spacer(Modifier.width(12.dp))
        Text(title)
    }
}

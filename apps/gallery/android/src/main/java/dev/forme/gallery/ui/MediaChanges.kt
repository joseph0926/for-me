package dev.forme.gallery.ui

import android.app.Activity
import android.app.PendingIntent
import android.content.ContentResolver
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import android.provider.MediaStore
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.contentUri
import dev.forme.gallery.library.fitsOneRequest

/**
 * 사진의 원본 정보를 바꾸는 요청. 앱은 직접 바꾸지 않고 MediaStore 요청을 만들어 시스템에 넘긴다.
 * 시스템이 확인 창을 띄우거나, 미디어 관리 권한이 있으면 바로 끝낸다(docs/research.md#삭제와-휴지통).
 */
sealed interface MediaChange {
    val items: List<MediaItem>

    data class Favorite(override val items: List<MediaItem>, val on: Boolean) : MediaChange

    /** 휴지통으로. 시스템이 정한 기간 뒤 영구 삭제된다. */
    data class Trash(override val items: List<MediaItem>) : MediaChange

    /** 휴지통에서 되돌리기 */
    data class Restore(override val items: List<MediaItem>) : MediaChange

    /** 휴지통에서 영구 삭제. 되살릴 수 없다. */
    data class Purge(override val items: List<MediaItem>) : MediaChange
}

enum class ChangeOutcome {
    DONE,

    /** 확인 창에서 거절했다. 아무것도 바뀌지 않았다. */
    CANCELED,

    /** 요청을 만들지 못했다(항목이 이미 사라졌거나 권한이 없다). */
    FAILED,

    /** 한 번에 넣을 수 있는 항목 수를 넘었다. 요청하지 않았다. */
    TOO_MANY,
}

private fun MediaChange.request(resolver: ContentResolver): PendingIntent {
    val uris = items.map { it.contentUri() }
    return when (this) {
        is MediaChange.Favorite -> MediaStore.createFavoriteRequest(resolver, uris, on)
        is MediaChange.Trash -> MediaStore.createTrashRequest(resolver, uris, true)
        is MediaChange.Restore -> MediaStore.createTrashRequest(resolver, uris, false)
        is MediaChange.Purge -> MediaStore.createDeleteRequest(resolver, uris)
    }
}

/**
 * 요청을 한 번에 하나씩 넘기고 결과를 [onFinished]로 알린다. 확인 창이 떠 있는 동안 화면을 돌리면 결과를 받을 요청을 잊는다.
 * 그래도 바뀐 내용은 미디어 변경 알림으로 다시 읽으므로 화면은 맞게 바뀌고, 알림 띠만 나오지 않는다.
 */
class MediaChanger internal constructor(
    private val resolver: ContentResolver,
    private val launch: (IntentSenderRequest) -> Unit,
    private val finish: (MediaChange, ChangeOutcome) -> Unit,
) {
    internal var pending: MediaChange? by mutableStateOf(null)

    /** 결과를 기다리는 요청이 있으면 새 요청을 받지 않는다. */
    val busy: Boolean get() = pending != null

    fun run(change: MediaChange) {
        if (pending != null) return
        if (!fitsOneRequest(change.items.size)) {
            finish(change, ChangeOutcome.TOO_MANY)
            return
        }
        val intent = try {
            change.request(resolver)
        } catch (e: IllegalArgumentException) {
            finish(change, ChangeOutcome.FAILED)
            return
        } catch (e: SecurityException) {
            finish(change, ChangeOutcome.FAILED)
            return
        }
        pending = change
        launch(IntentSenderRequest.Builder(intent.intentSender).build())
    }

    internal fun onResult(resultCode: Int) {
        val change = pending ?: return
        pending = null
        finish(change, if (resultCode == Activity.RESULT_OK) ChangeOutcome.DONE else ChangeOutcome.CANCELED)
    }
}

@Composable
fun rememberMediaChanger(onFinished: (MediaChange, ChangeOutcome) -> Unit): MediaChanger {
    val resolver = LocalContext.current.contentResolver
    val finish by rememberUpdatedState(onFinished)
    var changer: MediaChanger? = null
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { result ->
        changer?.onResult(result.resultCode)
    }
    changer = remember(resolver, launcher) { MediaChanger(resolver, { launcher.launch(it) }, { change, outcome -> finish(change, outcome) }) }
    return changer
}

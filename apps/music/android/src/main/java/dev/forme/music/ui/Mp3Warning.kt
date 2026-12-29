package dev.forme.music.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.ui.platform.LocalContext
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import dev.forme.music.data.mayBeTruncated
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val headerReads = Dispatchers.IO.limitedParallelism(2)
internal const val MP3_WARNING = "파일이 잘렸을 수 있어요"

/** 화면에 들어온 행만 검사한다. 같은 주소의 파일이 바뀔 수 있어 앱으로 돌아오면 다시 확인한다. */
@Composable
internal fun showMp3Warning(uri: String): Boolean = key(uri) {
    val resolver = LocalContext.current.contentResolver
    val owner = LocalLifecycleOwner.current
    val short by produceState(false, owner) {
        owner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            value = false
            value = withContext(headerReads) { resolver.mayBeTruncated(uri.toUri()) }
        }
    }
    short
}

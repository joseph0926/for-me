package dev.forme.video.player

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.util.LruCache
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException

/**
 * 편집하는 동안 한 영상의 장면 그림을 작게 뽑아 메모리에만 둔다. 파일은 한 번 열어 [close]까지 다시 쓴다.
 * 그림을 뽑을 수 없는 영상은 null로 남고 편집은 그대로 할 수 있다.
 */
internal class SceneFrames(private val context: Context, private val uri: Uri, private val widthPx: Int, private val heightPx: Int) {
    private data class Key(val timeMs: Long, val exact: Boolean)

    private val cache = object : LruCache<Key, Bitmap>(16 * 1024 * 1024) {
        override fun sizeOf(key: Key, value: Bitmap) = value.allocationByteCount
    }
    private val missing = mutableSetOf<Key>()
    private val file = Mutex()
    private var retriever: MediaMetadataRetriever? = null
    private var closed = false

    /** 그림이 새로 들어올 때마다 바뀐다. 그리는 쪽이 읽으면 새 그림으로 다시 그린다. */
    private var revision by mutableIntStateOf(0)

    /** [timeMs]에 가까운 기준 장면. 아직 뽑지 않았으면 null이다. */
    fun near(timeMs: Long): ImageBitmap? = cached(Key(timeMs, exact = false))

    /** [timeMs]의 장면. 아직 뽑지 않았으면 null이다. */
    fun at(timeMs: Long): ImageBitmap? = cached(Key(timeMs, exact = true))

    suspend fun loadNear(timeMs: Long) = load(Key(timeMs, exact = false))

    suspend fun loadAt(timeMs: Long) = load(Key(timeMs, exact = true))

    private fun cached(key: Key): ImageBitmap? {
        revision
        return cache.get(key)?.asImageBitmap()
    }

    // 캐시와 없는 그림 목록은 Compose의 메인 스레드에서만 만진다.
    private suspend fun load(key: Key) {
        if (Build.VERSION.SDK_INT < 27 || cache.get(key) != null || key in missing) return
        val frame = withContext(Dispatchers.IO) { file.withLock { if (closed) null else extract(key) } }
        if (frame == null) missing += key else {
            cache.put(key, frame)
            revision++
        }
    }

    @androidx.annotation.RequiresApi(27)
    private fun extract(key: Key): Bitmap? = try {
        val source = retriever ?: MediaMetadataRetriever().also {
            retriever = it
            it.setDataSource(context, uri)
        }
        val timeUs = key.timeMs * 1000
        val exactFrame = if (key.exact) {
            source.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST, widthPx, heightPx)
        } else null
        exactFrame ?: source.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, widthPx, heightPx)
    } catch (_: RuntimeException) {
        null
    } catch (_: IOException) {
        null
    }

    /** 진행 중인 추출이 끝난 뒤 닫는다. 화면을 닫는 쪽은 기다리지 않는다. */
    fun close() {
        CoroutineScope(Dispatchers.IO).launch {
            file.withLock {
                closed = true
                retriever?.release()
                retriever = null
            }
        }
    }
}

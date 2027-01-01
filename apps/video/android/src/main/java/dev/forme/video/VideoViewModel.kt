package dev.forme.video

import android.app.Application
import android.database.sqlite.SQLiteException
import android.net.Uri
import android.os.Bundle
import android.provider.DocumentsContract
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.core.os.bundleOf
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import dev.forme.video.data.FolderQueue
import dev.forme.video.data.PlaybackRecord
import dev.forme.video.data.QueuedVideo
import dev.forme.video.data.folderQueue
import dev.forme.video.data.keepDocumentAccess
import dev.forme.video.data.readVideoFolder
import dev.forme.video.player.ClipContainer
import dev.forme.video.player.ClipRange
import dev.forme.video.player.ClipTargetExistsException
import dev.forme.video.player.VideoScale
import dev.forme.video.player.exportClips
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class VideoSelection(
    val uri: Uri,
    val sequence: Long,
    val accessUri: Uri = uri,
    queue: FolderQueue? = null,
    val savedTitle: String? = null,
    val generation: Long = 0,
) {
    var wantsToPlay by mutableStateOf(true)
    var queue by mutableStateOf(queue)
        internal set
}

/** 새 영상으로 저장할 내용. 저장할 곳을 고르는 동안과 실패한 뒤 다시 저장할 때까지 쓴다. */
internal data class ClipRequest(val source: Uri, val container: ClipContainer, val clips: List<ClipRange>, val fileName: String)

internal sealed interface ClipSave {
    data class Running(val percent: Int) : ClipSave
    data class Saved(val uri: Uri) : ClipSave
    data class Failed(val message: Int) : ClipSave
}

class VideoViewModel(application: Application, saved: SavedStateHandle) : AndroidViewModel(application) {
    internal val folders = (application as VideoApplication).folders
    val repository = (application as VideoApplication).repository
    private val mutableSelection = MutableStateFlow<VideoSelection?>(null)
    val selection = mutableSelection.asStateFlow()
    private val mutableNotice = MutableStateFlow<Int?>(null)
    val notice = mutableNotice.asStateFlow()
    internal val removals = (application as VideoApplication).removals
    val recent = combine(repository.recent, removals.hidden) { records, hidden ->
        records.filterNot { it.uri in hidden }
    }.catch {
        mutableNotice.value = R.string.storage_failed
        emit(emptyList<PlaybackRecord>())
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(), emptyList())
    private var sequence = 0L
    /** 앱을 쓰는 동안 다음 영상에도 이어지는 재생 속도. 앱을 다시 시작하면 1배로 돌아간다. */
    var playbackRate by mutableFloatStateOf(1f)
    private val playerSettings = application.getSharedPreferences("player_settings", Application.MODE_PRIVATE)
    /** 모든 영상에 쓰는 화면 모드. 앱을 다시 시작해도 유지한다. */
    var videoScale by mutableStateOf(VideoScale.fromStored(playerSettings.getString(VIDEO_SCALE_KEY, null)))
        private set

    /** 구간을 이어 새 영상으로 저장하는 작업. 화면을 돌리거나 다른 앱에 다녀와도 이어진다. */
    internal var clipSave by mutableStateOf<ClipSave?>(null)
        private set
    internal var clipRequest: ClipRequest? = null
    private var clipJob: Job? = null

    init {
        saved.get<Bundle>(PAUSED_SCREEN)?.let(::restorePausedScreen)
        // 화면이 저장될 때의 재생 의도만 읽는다. 뒤로 가거나 다시 재생하면 이전 일시정지는 남기지 않는다.
        saved.setSavedStateProvider(PAUSED_SCREEN) {
            val current = selection.value
            if (current == null || current.wantsToPlay) Bundle() else bundleOf(
                "uri" to current.uri.toString(),
                "access" to current.accessUri.toString(),
                "sequence" to current.sequence,
                "title" to current.savedTitle,
                "tree" to current.queue?.tree?.toString(),
                "directory" to current.queue?.directoryId,
            )
        }
    }

    private fun restorePausedScreen(screen: Bundle) {
        val address = screen.getString("uri") ?: return
        val access = screen.getString("access")?.toUri() ?: return
        val title = screen.getString("title")
        val tree = screen.getString("tree")?.toUri()
        val directory = screen.getString("directory")
        // 폴더 전체를 화면 상태에 넣지 않는다. 현재 영상의 자막은 바로 찾고 다음 영상 순서는 다시 읽는다.
        val queue = if (tree != null && directory != null) {
            val video = QueuedVideo(DocumentsContract.getDocumentId(access), title.orEmpty())
            FolderQueue(tree, directory, listOf(video), 0)
        } else null
        sequence = screen.getLong("sequence")
        val current = VideoSelection(address.toUri(), sequence, access, queue, title, repository.generation(address))
        current.wantsToPlay = false
        mutableSelection.value = current
        if (queue != null) restoreQueue(current, queue)
    }

    private fun restoreQueue(current: VideoSelection, queue: FolderQueue) {
        val id = queue.current?.documentId ?: return
        viewModelScope.launch {
            val listing = try {
                withContext(Dispatchers.IO) {
                    readVideoFolder(getApplication<Application>().contentResolver, queue.tree, queue.directoryId)
                }
            } catch (_: IOException) {
                return@launch
            } catch (error: CancellationException) {
                throw error
            } catch (_: RuntimeException) {
                // 폴더 제공자가 목록 조회를 거부해도 현재 파일을 따로 열 수 있다.
                return@launch
            }
            if (selection.value !== current || listing.loading) return@launch
            val restored = folderQueue(queue.tree, queue.directoryId, listing.entries, id)
            if (restored.current != null) current.queue = restored
        }
    }

    internal fun saveClips(target: Uri) {
        val (source, container, clips) = clipRequest ?: return
        if (clipJob?.isActive == true) return
        clipSave = ClipSave.Running(0)
        clipJob = viewModelScope.launch {
            clipSave = try {
                exportClips(getApplication<Application>().contentResolver, source, target, container, clips) { percent ->
                    // 취소한 뒤 늦게 도착한 진행률이 닫은 창을 다시 띄우지 않게 한다.
                    viewModelScope.launch { if (clipSave is ClipSave.Running) clipSave = ClipSave.Running(percent) }
                }
                ClipSave.Saved(target)
            } catch (error: CancellationException) {
                clipSave = null
                throw error
            } catch (_: ClipTargetExistsException) {
                ClipSave.Failed(R.string.clip_target_exists)
            } catch (_: IOException) {
                ClipSave.Failed(R.string.clip_failed)
            } catch (_: RuntimeException) {
                // 저장 위치의 제공자나 Android의 파일 쓰기 기능이 거부하면 여러 종류의 예외가 난다.
                ClipSave.Failed(R.string.clip_failed)
            }
        }
    }

    internal fun cancelClipSave() {
        clipJob?.cancel()
    }

    internal fun dismissClipSave() {
        clipSave = null
    }

    fun changeVideoScale(scale: VideoScale) {
        videoScale = scale
        playerSettings.edit { putString(VIDEO_SCALE_KEY, scale.name) }
    }

    internal suspend fun findFolderRecord(uri: String): PlaybackRecord? = try {
        repository.find(uri)
    } catch (_: SQLiteException) {
        mutableNotice.value = R.string.storage_failed
        null
    }

    fun select(uri: Uri, fromPicker: Boolean) {
        mutableNotice.value = null
        if (fromPicker && !keepReadAccess(uri)) mutableNotice.value = R.string.temporary_access
        val accessUri = if (fromPicker) uri else folders.readableUri(uri)
        selectVideo(uri, accessUri, null)
    }

    /**
     * 다른 앱이 넘긴 영상을 연다. 그 앱이 유지 가능한 권한을 주지 않으면 대부분 이렇게 되므로 실패해도 안내하지 않는다.
     * 권한을 유지하지 못한 영상도 이어보기 기록에 남기며, 나중에 최근 목록에서 열지 못하면 다시 선택 안내가 나온다.
     */
    fun openFromOtherApp(uri: Uri) {
        mutableNotice.value = null
        keepReadAccess(uri)
        selectVideo(uri, uri, null)
    }

    /** 앱을 다시 켠 뒤에도 [uri]를 읽을 수 있게 권한을 유지한다. 권한을 준 쪽이 유지를 허락하지 않았으면 false다. */
    private fun keepReadAccess(uri: Uri): Boolean = try {
        keepDocumentAccess(getApplication(), uri)
        true
    } catch (_: SecurityException) {
        false
    }

    fun playFromFolder(access: Uri, queue: FolderQueue?) {
        mutableNotice.value = null
        selectVideo(folders.rememberVideo(access), access, queue)
    }

    private fun selectVideo(uri: Uri, access: Uri, queue: FolderQueue?) {
        val address = uri.toString()
        val title = recent.value.firstOrNull { it.uri == address }?.title ?: queue?.current?.title
        mutableSelection.value = VideoSelection(uri, ++sequence, access, queue, title, repository.generation(address))
    }

    /** 같은 폴더의 다음 영상을 폴더 목록에서 연 것과 같은 방식으로 연다. */
    fun playNext() {
        val queue = mutableSelection.value?.queue ?: return
        val next = queue.next ?: return
        playFromFolder(DocumentsContract.buildDocumentUriUsingTree(queue.tree, next.documentId), queue.advanced())
    }

    fun closeVideo() {
        mutableSelection.value = null
        mutableNotice.value = null
    }
}

private const val PAUSED_SCREEN = "paused_screen"
private const val VIDEO_SCALE_KEY = "video_scale"

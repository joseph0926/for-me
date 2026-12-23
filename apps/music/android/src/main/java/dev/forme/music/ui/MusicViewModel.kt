package dev.forme.music.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.forme.music.data.MusicDatabase
import dev.forme.music.data.MusicLibrary
import dev.forme.music.data.PlaylistRecord
import dev.forme.music.data.PlaylistSummary
import dev.forme.music.data.PlaylistTrackRecord
import dev.forme.music.data.Track
import dev.forme.music.data.bySavedUri
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** 음악 접근 권한. [BLOCKED]는 시스템이 더는 묻지 않아 설정 화면으로만 허용할 수 있는 상태다. */
enum class AudioAccess { NOT_ASKED, GRANTED, DENIED, BLOCKED }

/** 곡 목록을 처음 읽기 전([Loading])과 읽은 뒤([Loaded])를 구분한다. 빈 목록과 아직 모름을 섞지 않기 위해서다. */
sealed interface LibraryState {
    data object Loading : LibraryState
    data class Loaded(val tracks: List<Track>) : LibraryState
}

/** 재생 목록의 한 줄. 파일이 사라졌거나 권한이 없으면 [track]이 null이다. */
data class PlaylistLine(val record: PlaylistTrackRecord, val track: Track?)

class MusicViewModel(application: Application, savedState: SavedStateHandle) : AndroidViewModel(application) {
    val selectionDraft = SelectionDraft(application, savedState)
    private val database = MusicDatabase.get(application)
    private val library = MusicLibrary(application, database)
    private val playlistEdits = Mutex()
    private var canReadMedia = false
    private var refreshJob: Job? = null
    private val _notices = Channel<Notice>(Channel.BUFFERED)
    private val _restoredRow = MutableStateFlow<RestoredRow?>(null)

    private val _libraryState = MutableStateFlow<LibraryState>(LibraryState.Loading)
    val libraryState: StateFlow<LibraryState> = _libraryState.asStateFlow()

    val notices: Flow<Notice> = _notices.receiveAsFlow()

    /** 방금 되돌린 줄. 어느 줄이 돌아왔는지 잠깐 표시할 동안만 값이 있다. */
    val restoredRow: StateFlow<RestoredRow?> = _restoredRow.asStateFlow()
    val player = PlayerConnection(application, onNotice = { _notices.trySend(it) }, onRestored = ::markRestored)
    val playlists: StateFlow<List<PlaylistSummary>> =
        database.playlists().summaries().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** 화면이 다시 보일 때마다 부른다. 그 사이 곡이 추가되거나 지워졌을 수 있다. */
    fun refresh(hasAudioPermission: Boolean) {
        canReadMedia = hasAudioPermission
        refreshJob?.cancel()
        refreshJob = viewModelScope.launch {
            _libraryState.value = LibraryState.Loaded(library.load(hasAudioPermission))
        }
    }

    fun addPicked(uris: List<Uri>, hasAudioPermission: Boolean) {
        if (uris.isEmpty()) return
        canReadMedia = hasAudioPermission
        viewModelScope.launch {
            val added = library.addPicked(uris, System.currentTimeMillis())
            if (added < uris.size) _notices.trySend(Notice("${uris.size - added}개 파일은 추가하지 못했습니다."))
            refresh(canReadMedia)
        }
    }

    fun playlistLines(playlistId: Long): Flow<List<PlaylistTrackRecord>> = database.playlists().tracks(playlistId)

    fun linesOf(records: List<PlaylistTrackRecord>, tracks: List<Track>): List<PlaylistLine> {
        val byUri = tracks.bySavedUri()
        return records.map { PlaylistLine(it, byUri[it.uri]) }
    }

    /** 재생할 수 있는 곡만 대기열에 넣는다. [startIndex]가 재생할 수 없는 곡이면 그다음 재생할 수 있는 곡부터 시작한다. */
    fun playPlaylist(lines: List<PlaylistLine>, startIndex: Int, shuffle: Boolean = false) {
        val playable = lines.withIndex().filter { it.value.track != null }
        if (playable.isEmpty()) {
            _notices.trySend(Notice("재생할 수 있는 곡이 없습니다."))
            return
        }
        val start = playable.indexOfFirst { it.index >= startIndex }.coerceAtLeast(0)
        player.play(playable.map { it.value.track!! }, start, shuffle)
    }

    /** 새 재생 목록을 만들고 [tracks]를 그 순서대로 넣는다. */
    fun createPlaylist(name: String, tracks: List<Track> = emptyList()) {
        viewModelScope.launch {
            playlistEdits.withLock {
                val id = database.playlists().create(PlaylistRecord(name = name.trim(), createdAtMs = System.currentTimeMillis()))
                if (tracks.isNotEmpty()) {
                    database.playlists().replaceTracks(id, tracks.map { it.uri to it.name })
                    notifyResult(if (tracks.size == 1) "${name.trim()}에 추가했습니다." else "${name.trim()}에 ${tracks.size}곡을 추가했습니다.")
                }
            }
        }
    }

    /**
     * 여러 곡을 재생 목록 끝에 붙인다. 묶음을 통째로 담을 때 같은 곡이 두 번 들어가지 않도록 이미 있는 곡은 건너뛴다.
     * 곡 하나를 담는 [addToPlaylist]는 예전처럼 겹쳐 넣는다.
     */
    fun addAllToPlaylist(playlist: PlaylistRecord, tracks: List<Track>) = editPlaylist(playlist.id) { current ->
        val existing = current.mapTo(HashSet()) { it.first }
        val added = tracks.distinctBy { it.uri }.filter { it.uri !in existing && it.alternateUris.none(existing::contains) }
        val skipped = tracks.size - added.size
        notifyResult(
            when {
                added.isEmpty() -> "${playlist.name}에 이미 모두 있습니다."
                skipped > 0 -> "${playlist.name}에 ${added.size}곡을 추가하고 이미 있는 ${skipped}곡은 건너뛰었습니다."
                else -> "${playlist.name}에 ${added.size}곡을 추가했습니다."
            },
        )
        current + added.map { it.uri to it.name }
    }

    fun renamePlaylist(playlistId: Long, name: String) {
        viewModelScope.launch { database.playlists().rename(playlistId, name.trim()) }
    }

    fun deletePlaylist(playlistId: Long) {
        viewModelScope.launch { database.playlists().delete(playlistId) }
    }

    fun addToPlaylist(playlist: PlaylistRecord, track: Track) = editPlaylist(playlist.id) { tracks ->
        notifyResult("${playlist.name}에 추가했습니다.")
        tracks + (track.uri to track.name)
    }

    fun removeFromPlaylist(playlistId: Long, index: Int) = editPlaylist(playlistId) { tracks ->
        val removed = tracks.getOrNull(index) ?: return@editPlaylist tracks
        val remaining = tracks.filterIndexed { i, _ -> i != index }
        notifyResult("재생 목록에서 뺐습니다.") { restoreToPlaylist(playlistId, index, removed, remaining) }
        remaining
    }

    /** 뺀 자리에 다시 넣는다. 그 사이 목록이 바뀌었거나 지워졌으면 자리를 알 수 없으므로 넣지 않는다. */
    private fun restoreToPlaylist(playlistId: Long, index: Int, removed: Pair<String, String>, remaining: List<Pair<String, String>>) {
        viewModelScope.launch {
            playlistEdits.withLock {
                val exists = database.playlists().summaries().first().any { it.playlist.id == playlistId }
                val current = database.playlists().currentTracks(playlistId).map { it.uri to it.name }
                if (!exists || current != remaining) {
                    _notices.trySend(Notice("그 사이 재생 목록이 바뀌어 되돌리지 못했습니다."))
                    return@withLock
                }
                database.playlists().replaceTracks(playlistId, remaining.toMutableList().apply { add(index, removed) })
                markRestored(RestoredRow(index, removed.first, playlistId))
            }
        }
    }

    fun moveInPlaylist(playlistId: Long, from: Int, to: Int) = editPlaylist(playlistId) { tracks ->
        if (from !in tracks.indices || to !in tracks.indices) return@editPlaylist tracks
        tracks.toMutableList().apply { add(to, removeAt(from)) }
    }

    /** 읽고 고쳐 쓰는 사이에 다른 편집이 끼어들지 않도록 재생 목록 편집은 하나씩 한다. */
    private fun editPlaylist(playlistId: Long, change: (List<Pair<String, String>>) -> List<Pair<String, String>>) {
        viewModelScope.launch {
            playlistEdits.withLock {
                val current = database.playlists().currentTracks(playlistId).map { it.uri to it.name }
                database.playlists().replaceTracks(playlistId, change(current))
            }
        }
    }

    private fun notifyResult(text: String, undo: (() -> Unit)? = null) {
        _notices.trySend(Notice(text, isResult = true, undo = undo))
    }

    private fun markRestored(row: RestoredRow) {
        _restoredRow.value = row
        viewModelScope.launch {
            delay(RESTORED_MARK_MS)
            _restoredRow.compareAndSet(row, null)
        }
    }

    override fun onCleared() {
        selectionDraft.clear()
        player.release()
    }

    private companion object {
        /** 되돌린 줄이 화면에 나타나 표시를 시작하기에 넉넉한 시간. 표시 자체의 길이는 [restoredGlow]가 정한다. */
        const val RESTORED_MARK_MS = 1_000L
    }
}

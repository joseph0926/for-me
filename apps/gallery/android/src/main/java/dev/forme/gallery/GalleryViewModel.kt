package dev.forme.gallery

import android.app.Application
import android.database.sqlite.SQLiteConstraintException
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.forme.gallery.albums.AlbumDatabase
import dev.forme.gallery.albums.AlbumEntryRow
import dev.forme.gallery.albums.AlbumRow
import dev.forme.gallery.library.Library
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.MediaStoreSource
import dev.forme.gallery.library.resolveAlbum
import dev.forme.gallery.ui.ThumbnailLoader
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.ZoneId

/** 처음 읽기 전([Loading])과 읽은 뒤([Loaded])를 나눈다. 빈 보관함과 아직 모름을 섞지 않기 위해서다. */
sealed interface LibraryState {
    data object Loading : LibraryState

    /** [trashed]는 휴지통 항목으로, 최근에 옮긴 것이 먼저다. */
    data class Loaded(val library: Library, val trashed: List<MediaItem>) : LibraryState
}

/** 앱에서 만든 앨범과 지금 보관함에서 찾은 항목(최근 순). */
data class AppAlbum(val id: Long, val name: String, val items: List<MediaItem>)

/** 새 앨범 만들기 결과. 같은 이름이 있으면 만들지 않는다. */
sealed interface CreateAlbumResult {
    data class Created(val albumId: Long) : CreateAlbumResult
    data object NameTaken : CreateAlbumResult
}

class GalleryViewModel(application: Application) : AndroidViewModel(application) {
    private val source = MediaStoreSource(application.contentResolver)
    private val database = AlbumDatabase.open(application)
    private val albumDao = database.albums()
    val thumbnails = ThumbnailLoader(application.contentResolver)

    private val _library = MutableStateFlow<LibraryState>(LibraryState.Loading)
    val library: StateFlow<LibraryState> = _library.asStateFlow()

    /** 앱 앨범. 보관함을 읽기 전에는 빈 목록이다. */
    val albums: StateFlow<List<AppAlbum>> = combine(_library, albumDao.albums(), albumDao.entries()) { state, rows, entries ->
        val loaded = state as? LibraryState.Loaded ?: return@combine emptyList()
        val byAlbum = entries.groupBy({ it.albumId }, AlbumEntryRow::toEntry)
        rows.map { row ->
            val resolved = resolveAlbum(byAlbum[row.id].orEmpty(), loaded.library)
            if (resolved.remapped.isNotEmpty()) remap(resolved.remapped)
            AppAlbum(row.id, row.name, resolved.items)
        }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    private var loading: Job? = null

    /**
     * 화면이 다시 보일 때, 권한이 바뀔 때, 기기의 미디어가 바뀔 때 부른다. 목록은 저장하지 않고 매번 새로 읽는다.
     * 새 요청이 오면 이전 읽기를 취소해 늦게 끝난 옛 결과가 새 결과를 덮지 않게 한다.
     * [settleMillis]는 사진 여러 장이 잇달아 바뀔 때 알림마다 다시 읽지 않도록 기다리는 시간이다.
     */
    fun refresh(access: MediaAccess, settleMillis: Long = 0) {
        loading?.cancel()
        loading = viewModelScope.launch {
            if (settleMillis > 0) delay(settleMillis)
            val (items, trashed) = if (access == MediaAccess.NONE) {
                emptyList<MediaItem>() to emptyList()
            } else {
                withContext(Dispatchers.IO) { source.loadAll() to source.loadTrashed() }
            }
            val library = withContext(Dispatchers.Default) { Library(items, ZoneId.systemDefault()) }
            _library.value = LibraryState.Loaded(library, trashed)
        }
    }

    // 미디어 정보가 다시 만들어져 번호가 바뀐 사진을 새 번호로 고쳐 둔다. 다음부터는 번호로 바로 찾는다.
    private fun remap(pairs: List<Pair<Long, Long>>) {
        viewModelScope.launch(Dispatchers.IO) { pairs.forEach { (old, new) -> albumDao.remap(old, new) } }
    }

    suspend fun createAlbum(name: String, items: List<MediaItem>): CreateAlbumResult = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        try {
            val id = albumDao.createAlbum(AlbumRow(name = name, createdAtMillis = now)) { albumId -> items.map { it.toRow(albumId, now) } }
            CreateAlbumResult.Created(id)
        } catch (e: SQLiteConstraintException) {
            CreateAlbumResult.NameTaken
        }
    }

    /** 이미 들어 있던 사진은 건너뛰고, 새로 넣은 장수를 돌려준다. */
    suspend fun addToAlbum(albumId: Long, items: List<MediaItem>): Int = withContext(Dispatchers.IO) {
        val existing = albumDao.countExisting(albumId, items.map { it.id })
        val now = System.currentTimeMillis()
        albumDao.insertEntries(items.map { it.toRow(albumId, now) })
        items.size - existing
    }

    override fun onCleared() {
        database.close()
    }
}

private fun MediaItem.toRow(albumId: Long, addedAtMillis: Long) =
    AlbumEntryRow(albumId, id, relativePath, displayName, sizeBytes, takenAtMillis, addedAtMillis)

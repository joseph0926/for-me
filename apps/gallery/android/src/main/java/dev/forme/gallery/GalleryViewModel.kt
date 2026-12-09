package dev.forme.gallery

import android.app.Application
import android.database.sqlite.SQLiteConstraintException
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.forme.gallery.albums.AlbumDatabase
import dev.forme.gallery.albums.AlbumEntryRow
import dev.forme.gallery.albums.AlbumRow
import android.content.Context
import androidx.core.content.edit
import dev.forme.gallery.library.GallerySort
import dev.forme.gallery.library.SortKey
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
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.ZoneId

/** 처음 읽기 전([Loading])과 읽은 뒤([Loaded])를 나눈다. 빈 보관함과 아직 모름을 섞지 않기 위해서다. */
sealed interface LibraryState {
    data object Loading : LibraryState

    /** [trashed]는 휴지통 항목으로, 최근에 옮긴 것이 먼저다. */
    data class Loaded(val library: Library, val trashed: List<MediaItem>, val albums: List<AppAlbum>) : LibraryState
}

/** 앱에서 만든 앨범과 지금 보관함에서 찾은 항목(최근 순). */
data class AppAlbum(val id: Long, val name: String, val items: List<MediaItem>)

/** 새 앨범 만들기 결과. 같은 이름이 있으면 만들지 않는다. */
sealed interface CreateAlbumResult {
    data class Created(val albumId: Long) : CreateAlbumResult
    data object NameTaken : CreateAlbumResult
}

class GalleryViewModel(application: Application) : AndroidViewModel(application) {
    private val source = MediaStoreSource(application)
    private val database = AlbumDatabase.open(application)
    private val albumDao = database.albums()
    val thumbnails = ThumbnailLoader(application.contentResolver)

    private data class MediaSnapshot(val items: List<MediaItem>, val trashed: List<MediaItem>)

    private val media = MutableStateFlow<MediaSnapshot?>(null)

    private val preferences = application.getSharedPreferences("gallery-sort", Context.MODE_PRIVATE)
    private val sort = MutableStateFlow(GallerySort(
        key = SortKey.entries.find { it.name == preferences.getString("key", null) } ?: SortKey.MODIFIED,
        reversedKeys = SortKey.entries.filterTo(mutableSetOf()) { preferences.getBoolean(it.name, false) },
    ))

    fun chooseSort(next: GallerySort) {
        preferences.edit {
            putString("key", next.key.name)
            SortKey.entries.forEach { putBoolean(it.name, it in next.reversedKeys) }
        }
        sort.value = next
    }

    private val ordered = combine(media, sort) { snapshot, preference ->
        snapshot?.let { Library(it.items, ZoneId.systemDefault(), preference) to it.trashed }
    }.flowOn(Dispatchers.Default)

    // 앱 앨범과 앨범 이름 검색도 복원할 수 있도록 두 저장소의 첫 조회를 함께 기다린다.
    val library: StateFlow<LibraryState> = combine(ordered, albumDao.albums(), albumDao.entries()) { snapshot, rows, entries ->
        if (snapshot == null) return@combine LibraryState.Loading
        val (library, trashed) = snapshot
        val byAlbum = entries.groupBy { it.albumId }
        val albums = rows.map { row ->
            val saved = byAlbum[row.id].orEmpty()
            val resolved = resolveAlbum(saved.map(AlbumEntryRow::toEntry), library)
            if (resolved.updates.isNotEmpty()) albumDao.updateResolved(row.id, saved, resolved.updates)
            AppAlbum(row.id, row.name, resolved.items)
        }
        LibraryState.Loaded(library, trashed, albums)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, LibraryState.Loading)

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
            media.value = MediaSnapshot(items, trashed)
        }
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
    AlbumEntryRow(albumId, id, relativePath, displayName, sizeBytes, takenAtMillis, addedAtMillis, storeRowKey)

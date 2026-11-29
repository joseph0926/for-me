package dev.forme.gallery.albums

import android.content.Context
import androidx.room.AutoMigration
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Delete
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import dev.forme.gallery.library.AlbumEntry
import dev.forme.gallery.library.AlbumFile
import kotlinx.coroutines.flow.Flow

/** 앱에서 만든 앨범. 이름은 겹치지 않는다. */
@Entity(tableName = "albums", indices = [Index(value = ["name"], unique = true)])
data class AlbumRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val createdAtMillis: Long,
)

/**
 * 앨범에 넣은 사진 한 장. MediaStore 번호가 바뀌어도 같은 파일을 다시 찾도록 폴더, 파일 이름, 크기, 촬영 시각을 함께 둔다.
 * 앨범을 지우면 함께 지운다.
 */
@Entity(
    tableName = "album_entries",
    primaryKeys = ["albumId", "mediaId"],
    foreignKeys = [ForeignKey(entity = AlbumRow::class, parentColumns = ["id"], childColumns = ["albumId"], onDelete = ForeignKey.CASCADE)],
)
data class AlbumEntryRow(
    val albumId: Long,
    val mediaId: Long,
    val relativePath: String,
    val displayName: String,
    val sizeBytes: Long,
    val takenAtMillis: Long,
    val addedAtMillis: Long,
    val storeRowKey: String? = null,
) {
    fun toEntry() = AlbumEntry(mediaId, AlbumFile(relativePath, displayName, sizeBytes, takenAtMillis), storeRowKey)

    fun updated(entry: AlbumEntry) = copy(
        mediaId = entry.mediaId,
        relativePath = entry.file.relativePath,
        displayName = entry.file.displayName,
        sizeBytes = entry.file.sizeBytes,
        takenAtMillis = entry.file.takenAtMillis,
        storeRowKey = entry.storeRowKey,
    )
}

@Dao
abstract class AlbumDao {
    @Query("SELECT * FROM albums ORDER BY createdAtMillis, id")
    abstract fun albums(): Flow<List<AlbumRow>>

    @Query("SELECT * FROM album_entries ORDER BY addedAtMillis")
    abstract fun entries(): Flow<List<AlbumEntryRow>>

    /** 같은 이름이 있으면 SQLiteConstraintException */
    @Insert
    abstract suspend fun insertAlbum(album: AlbumRow): Long

    /** 이미 들어 있는 사진은 건너뛴다. */
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    abstract suspend fun insertEntries(entries: List<AlbumEntryRow>)

    @Query("SELECT COUNT(*) FROM album_entries WHERE albumId = :albumId AND mediaId IN (:mediaIds)")
    abstract suspend fun countExisting(albumId: Long, mediaIds: List<Long>): Int

    @Query("SELECT * FROM album_entries WHERE albumId = :albumId")
    abstract suspend fun albumEntries(albumId: Long): List<AlbumEntryRow>

    @Delete
    abstract suspend fun deleteEntries(entries: List<AlbumEntryRow>)

    @Transaction
    open suspend fun updateResolved(albumId: Long, saved: List<AlbumEntryRow>, updates: Map<Long, AlbumEntry>) {
        if (albumEntries(albumId).toSet() != saved.toSet()) return
        val updatedIds = saved.map { updates[it.mediaId]?.mediaId ?: it.mediaId }
        // 접근할 수 없는 사진이 목적 번호를 쓰면 그 사진의 기록도 보존한다.
        if (updatedIds.toSet().size != saved.size) return
        val moving = saved.filter { it.mediaId in updates }
        deleteEntries(moving)
        insertEntries(moving.map { it.updated(updates.getValue(it.mediaId)) })
    }

    @Transaction
    open suspend fun createAlbum(album: AlbumRow, entries: (Long) -> List<AlbumEntryRow>): Long {
        val id = insertAlbum(album)
        insertEntries(entries(id))
        return id
    }
}

/**
 * 앱 앨범 저장소. 앱을 업데이트해도 남는다. 구조를 바꾸면 버전을 올리고 기존 앨범을 옮기는 변환과 검사를 함께 더한다
 * (android/schemas에 버전마다 구조가 남는다).
 */
@Database(
    entities = [AlbumRow::class, AlbumEntryRow::class],
    version = 2,
    autoMigrations = [AutoMigration(from = 1, to = 2)],
    exportSchema = true,
)
abstract class AlbumDatabase : RoomDatabase() {
    abstract fun albums(): AlbumDao

    companion object {
        fun open(context: Context): AlbumDatabase =
            Room.databaseBuilder(context.applicationContext, AlbumDatabase::class.java, "albums.db").build()
    }
}

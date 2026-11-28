package dev.forme.gallery.albums

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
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
) {
    fun toEntry() = AlbumEntry(mediaId, relativePath, displayName, sizeBytes, takenAtMillis)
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

    /**
     * 번호가 바뀐 사진의 기록을 새 번호로 고친다. 같은 앨범에 새 번호가 이미 있으면 옛 기록은 두고 넘어간다
     * (OR IGNORE). 그때 옛 기록은 보이지 않는 채 남는다.
     */
    @Query("UPDATE OR IGNORE album_entries SET mediaId = :newId WHERE mediaId = :oldId")
    abstract suspend fun remap(oldId: Long, newId: Long)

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
@Database(entities = [AlbumRow::class, AlbumEntryRow::class], version = 1, exportSchema = true)
abstract class AlbumDatabase : RoomDatabase() {
    abstract fun albums(): AlbumDao

    companion object {
        fun open(context: Context): AlbumDatabase =
            Room.databaseBuilder(context.applicationContext, AlbumDatabase::class.java, "albums.db").build()
    }
}

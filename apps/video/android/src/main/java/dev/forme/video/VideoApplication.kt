package dev.forme.video

import dev.forme.video.data.RemovalHistory
import android.app.Application
import androidx.room.Room
import dev.forme.video.data.PlaybackDatabase
import dev.forme.video.data.PlaybackRepository
import dev.forme.video.data.VideoFolders

class VideoApplication : Application() {
    internal val folders by lazy { VideoFolders(this) }
    internal val removals by lazy { RemovalHistory(this, repository, folders) }
    val repository by lazy {
        PlaybackRepository(
            Room.databaseBuilder(this, PlaybackDatabase::class.java, "playback.db").build()
        )
    }
}

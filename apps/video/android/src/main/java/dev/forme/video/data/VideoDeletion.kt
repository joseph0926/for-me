package dev.forme.video.data

import android.os.Environment
import android.system.ErrnoException
import android.system.Os
import java.util.Locale
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.os.storage.StorageManager
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.provider.MediaStore
import androidx.core.net.toUri
import java.io.IOException

internal data class DeleteVideo(val key: String, val access: Uri, val title: String)
internal fun PlaybackRecord.deleteVideo(folders: VideoFolders) =
    DeleteVideo(uri, folders.folderAddress(uri.toUri()) ?: uri.toUri(), title)

internal enum class DeleteMethod { Trash, Permanent, Unavailable }
internal data class DeleteCheck(
    val video: DeleteVideo,
    val method: DeleteMethod,
    val address: Uri = video.access,
    val identity: String = video.key,
    val probe: Uri = address,
)

// DocumentsContract.Root.FLAG_REMOVABLE_SD는 시스템 제공자가 노출하는 열의 비트다.
private const val REMOVABLE_SD_FLAG = 1 shl 18
private const val read = Intent.FLAG_GRANT_READ_URI_PERMISSION
private const val write = Intent.FLAG_GRANT_WRITE_URI_PERMISSION

/** 선택기가 실제로 준 권한만 유지한다. 읽기 전용 선택과 지난 버전의 권한도 계속 쓸 수 있다. */
internal fun keepDocumentAccess(context: Context, uri: Uri) {
    if (hasWrite(context, uri)) {
        try {
            context.contentResolver.takePersistableUriPermission(uri, read or write)
            return
        } catch (_: SecurityException) {
            // 제공자가 쓰기 권한의 유지만 거절할 수 있다.
        }
    }
    context.contentResolver.takePersistableUriPermission(uri, read)
}

internal fun releaseDocumentAccess(context: Context, uri: Uri) {
    val resolver = context.contentResolver
    val permission = resolver.persistedUriPermissions.firstOrNull { it.uri == uri } ?: return
    val flags = (if (permission.isReadPermission) read else 0) or (if (permission.isWritePermission) write else 0)
    try {
        resolver.releasePersistableUriPermission(uri, flags)
    } catch (_: SecurityException) {
        // 파일이 사라지면서 시스템에서 이미 해제한 권한이다.
    }
}

private fun hasWrite(context: Context, uri: Uri) =
    context.checkUriPermission(uri, Process.myPid(), Process.myUid(), write) == PackageManager.PERMISSION_GRANTED

internal class VideoDeletion(private val context: Context) {
    private val resolver = context.contentResolver

    fun inspect(video: DeleteVideo): DeleteCheck {
        val unavailable = DeleteCheck(video, DeleteMethod.Unavailable)
        val uri = video.access
        if (uri.scheme != "content") return unavailable
        return try {
            when (uri.authority) {
                MediaStore.AUTHORITY -> media(video, uri) ?: unavailable
                "com.android.externalstorage.documents", "com.android.providers.media.documents",
                "com.android.providers.downloads.documents" -> {
                    if (!DocumentsContract.isDocumentUri(context, uri)) return unavailable
                    val projected = if (Build.VERSION.SDK_INT >= 30) {
                        try { MediaStore.getMediaUri(context, uri) } catch (_: RuntimeException) { null }
                    } else null
                    val trash = projected?.let {
                        try { media(video, it) } catch (_: RuntimeException) { null }
                    }
                    trash ?: document(video) ?: unavailable
                }
                else -> unavailable
            }
        } catch (_: RuntimeException) {
            unavailable
        }
    }

    private fun media(video: DeleteVideo, uri: Uri): DeleteCheck? {
        if (uri.authority != MediaStore.AUTHORITY) return null
        val parts = uri.pathSegments
        val id = parts.lastOrNull()?.toLongOrNull() ?: return null
        val collection = parts.drop(1).dropLast(1)
        if (collection != listOf("video", "media") && collection != listOf("file")) return null
        if (Build.VERSION.SDK_INT < 30) {
            if (!hasWrite(context, uri) || !hasLocalBackingFile(uri)) return null
            return resolver.query(uri, arrayOf("_id", "_display_name", "mime_type"), null, null, null)?.use {
                if (!it.moveToFirst() || it.getLong(0) != id) return null
                val name = it.getString(1) ?: return null
                if (pendingMediaName.matches(name) || !isVideoFile(name, it.getString(2).orEmpty())) return null
                DeleteCheck(video.copy(title = name), DeleteMethod.Permanent, uri)
            }
        }
        val volumes = MediaStore.getExternalVolumeNames(context)
        if (parts.first() != "external" && parts.first() !in volumes) return null
        val columns = if (collection == listOf("file")) arrayOf("_id", "_display_name", "mime_type", "volume_name", "media_type")
            else arrayOf("_id", "_display_name", "mime_type", "volume_name")
        return resolver.query(uri, columns, null, null, null)?.use {
            if (!it.moveToFirst() || it.getLong(0) != id || it.getString(3) !in volumes) return null
            val name = it.getString(1) ?: return null
            if (it.columnCount > 4 && it.getInt(4) != MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO) return null
            if (!isVideoFile(name, it.getString(2).orEmpty()) || pendingMediaName.matches(name)) return null
            val volume = it.getString(3)
            if (!isLocalVolume(volume)) return null
            // 시스템 휴지통은 같은 파일이어도 /file/ 주소를 받지 않고 영상 컬렉션 주소를 요구한다.
            val target = if (collection == listOf("file")) MediaStore.Video.Media.getContentUri(volume, id) else uri
            DeleteCheck(video.copy(title = name), DeleteMethod.Trash, target, "$volume/$id", uri)
        }
    }

    private fun isLocalVolume(id: String): Boolean {
        val volumes = context.getSystemService(StorageManager::class.java).storageVolumes
        if (id == "primary" || id == "external_primary") return volumes.any { it.isPrimary && it.isEmulated }
        if (volumes.none { it.uuid?.equals(id, ignoreCase = true) == true }) return false
        // Android 외부 저장소 제공자가 SD 카드로 표시한 볼륨만 허용한다. USB와 구분할 수 없으면 보존한다.
        val root = DocumentsContract.buildRootUri("com.android.externalstorage.documents", id.uppercase(Locale.ROOT))
        return resolver.query(root, arrayOf(DocumentsContract.Root.COLUMN_FLAGS), null, null, null)?.use {
            it.moveToFirst() && it.getInt(0) and REMOVABLE_SD_FLAG != 0
        } == true
    }

    // 다운로드와 미디어 문서는 이름만으로 저장소를 알 수 없어 실제로 열린 파일의 위치를 확인한다.
    private fun hasLocalBackingFile(uri: Uri): Boolean = try {
        resolver.openFileDescriptor(uri, "r")?.use {
            val path = Os.readlink("/proc/self/fd/${it.fd}")
            val internal = Environment.getExternalStorageDirectory().absolutePath
            when {
                path.startsWith("$internal/") -> isLocalVolume("primary")
                path.startsWith("/storage/") -> isLocalVolume(path.removePrefix("/storage/").substringBefore('/'))
                else -> false
            }
        } == true
    } catch (_: IOException) {
        false
    } catch (_: ErrnoException) {
        false
    }

    private fun document(video: DeleteVideo): DeleteCheck? {
        val uri = video.access
        if (!hasWrite(context, uri)) return null
        val id = DocumentsContract.getDocumentId(uri)
        if (uri.authority == "com.android.externalstorage.documents") {
            val volume = id.substringBefore(':')
            if (':' !in id || !isLocalVolume(volume)) return null
        } else if (!hasLocalBackingFile(uri)) return null
        val columns = arrayOf(Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_FLAGS)
        return resolver.query(uri, columns, null, null, null)?.use {
            if (!it.moveToFirst()) return null
            val name = it.getString(0) ?: return null
            if (pendingMediaName.matches(name) || !isVideoFile(name, it.getString(1).orEmpty()) ||
                it.getInt(2) and Document.FLAG_SUPPORTS_DELETE == 0) return null
            DeleteCheck(video.copy(title = name), DeleteMethod.Permanent)
        }
    }

    fun isTrashed(uri: Uri): Boolean? {
        if (Build.VERSION.SDK_INT < 30) return null
        val query = android.os.Bundle().apply {
            putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, MediaStore.MATCH_INCLUDE)
        }
        return try {
            resolver.query(uri, arrayOf(MediaStore.MediaColumns.IS_TRASHED), query, null)?.use {
                if (it.moveToFirst()) it.getInt(0) != 0 else null
            }
        } catch (_: RuntimeException) {
            null
        }
    }

    fun permanentlyDelete(checked: DeleteCheck): Boolean {
        if (checked.method != DeleteMethod.Permanent || inspect(checked.video) != checked) return false
        return try {
            if (checked.address.authority == MediaStore.AUTHORITY) {
                resolver.delete(checked.address, null, null) == 1
            } else DocumentsContract.deleteDocument(resolver, checked.address)
        } catch (_: IOException) {
            false
        } catch (_: RuntimeException) {
            false
        }
    }
}

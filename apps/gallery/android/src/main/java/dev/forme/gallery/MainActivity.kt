package dev.forme.gallery

import android.content.Intent
import android.database.ContentObserver
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.mutableStateOf
import androidx.core.content.edit
import dev.forme.gallery.library.MediaStoreSource
import dev.forme.gallery.ui.GalleryApp

class MainActivity : ComponentActivity() {
    private val viewModel: GalleryViewModel by viewModels()
    private val access = mutableStateOf(MediaAccess.NONE)
    private val canAskAccess = mutableStateOf(true)

    /**
     * 미디어 관리 권한. 휴대폰을 다시 켜면 꺼져 있던 일이 있어(docs/verification.md의 Android 14 재실험)
     * 저장하지 않고 화면이 다시 보일 때마다 읽는다.
     */
    private val canManageMedia = mutableStateOf(false)
    private val manageMediaAsked = mutableStateOf(false)
    private val prefs by lazy { getSharedPreferences(PREFS, MODE_PRIVATE) }

    private val requestAccess = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        updateAccess()
    }

    // 다른 앱이 사진을 찍거나 지우면 목록을 다시 읽는다. 화면이 보이는 동안만 지켜본다.
    private val mediaObserver = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) {
            viewModel.refresh(access.value, settleMillis = 300)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        manageMediaAsked.value = prefs.getBoolean(MANAGE_MEDIA_ASKED, false)
        setContent {
            val full = access.value == MediaAccess.FULL
            GalleryApp(
                viewModel = viewModel,
                access = access.value,
                canAskAccess = canAskAccess.value,
                onRequestAccess = ::requestMediaAccess,
                // 미디어 관리가 켜져 있어도 사진 읽기가 부분 허용이면 확인 창이 뜬다(최소 실험 결과).
                skipsConfirm = canManageMedia.value && full,
                showManageMediaGuide = full && !canManageMedia.value && !manageMediaAsked.value,
                onManageMediaGuideSeen = ::markManageMediaAsked,
                onOpenManageMediaSettings = ::openManageMediaSettings,
            )
        }
        // 처음 여는 사람에게만 바로 묻는다. 한 번 거절했으면 화면의 단추로 다시 묻는다.
        if (savedInstanceState == null && currentMediaAccess() == MediaAccess.NONE && !prefs.getBoolean(ASKED, false)) {
            requestMediaAccess()
        }
    }

    override fun onStart() {
        super.onStart()
        // 설정에서 권한을 바꾸고 돌아온 경우도 여기서 다시 읽는다.
        updateAccess()
        contentResolver.registerContentObserver(MediaStoreSource.filesCollection, true, mediaObserver)
    }

    override fun onStop() {
        contentResolver.unregisterContentObserver(mediaObserver)
        super.onStop()
    }

    private fun updateAccess() {
        access.value = currentMediaAccess()
        canManageMedia.value = MediaStore.canManageMedia(this)
        // 시스템이 더는 묻지 않는 상태(두 번 거절)는 "물어본 적 있음"과 "이유를 보여 줄 수 없음"이 함께일 때다.
        canAskAccess.value = !prefs.getBoolean(ASKED, false) ||
            shouldShowRequestPermissionRationale(android.Manifest.permission.READ_MEDIA_IMAGES)
        viewModel.refresh(access.value)
    }

    private fun requestMediaAccess() {
        if (access.value == MediaAccess.NONE && !canAskAccess.value) {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
            return
        }
        // 부분 허용이면 같은 요청이 사진 고르기와 모두 허용 창을 다시 연다.
        prefs.edit { putBoolean(ASKED, true) }
        requestAccess.launch(mediaPermissions)
    }

    private fun markManageMediaAsked() {
        prefs.edit { putBoolean(MANAGE_MEDIA_ASKED, true) }
        manageMediaAsked.value = true
    }

    /** 이 앱의 미디어 관리 설정 화면. 돌아오면 onStart에서 허용 여부를 다시 읽는다. */
    private fun openManageMediaSettings() {
        startActivity(Intent(Settings.ACTION_REQUEST_MANAGE_MEDIA, Uri.fromParts("package", packageName, null)))
    }

    private companion object {
        const val PREFS = "media_access"
        const val ASKED = "asked"

        /** 미디어 관리 허용 안내를 한 번 보였는지 */
        const val MANAGE_MEDIA_ASKED = "manage_media_asked"
    }
}

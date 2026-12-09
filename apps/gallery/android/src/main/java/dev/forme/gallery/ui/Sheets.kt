package dev.forme.gallery.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.delete
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.Image
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.forme.gallery.AppAlbum
import dev.forme.gallery.R
import dev.forme.gallery.library.MediaItem
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/** 아래에서 올라오는 시트로 하는 일 */
sealed interface SheetRequest {
    data class AddToAlbum(val items: List<MediaItem>) : SheetRequest
    data class NewAlbum(val items: List<MediaItem>) : SheetRequest
    data class Purge(val items: List<MediaItem>) : SheetRequest

    /**
     * 미디어 관리 허용 안내. 처음 휴지통 요청 때 한 번 보이고, "확인 창으로 계속"을 누르면 [change]를 이어 간다.
     * [message]와 [endsSelection]은 그 요청이 끝났을 때의 알림 문구와 고르기 닫기다.
     */
    data class ManageMedia(val change: MediaChange, val message: String?, val endsSelection: Boolean) : SheetRequest
}

/**
 * 사라지는 움직임 동안 마지막 내용을 보이기 위해, 마지막으로 받은 null이 아닌 값을 돌려준다.
 * 화면 상태가 아니라 그리기용 기억이라 바꿔도 다시 그리지 않는다.
 */
@Composable
private fun <T : Any> rememberLastNonNull(value: T?): T? {
    val last = remember { LastValue<T>() }
    if (value != null) last.value = value
    return last.value
}

private class LastValue<T : Any> {
    var value: T? = null
}

/** 이만큼 끌어 내리거나 빠르게 내리면 시트를 닫는다(Sheet.tsx의 80px, 500px/s). */
private val SheetCloseDistance = 80.dp
private val SheetCloseVelocity = 500.dp

/** 시트 앨범 이름 칸의 최대 글자 수(Sheets.tsx의 maxLength) */
private const val ALBUM_NAME_MAX = 30

/**
 * 시트 한 장이 올라오고 내려가는 자리. 바깥을 누르거나 뒤로를 누르면 닫고, 손잡이와 제목 줄을 아래로 끌어도 닫는다
 * (Sheet.tsx). 내려가는 동안에도 마지막 내용을 그대로 보인다.
 */
@Composable
fun BoxScope.SheetLayer(request: SheetRequest?, onDismiss: () -> Unit, content: @Composable (SheetRequest) -> Unit) {
    val shown = rememberLastNonNull(request)
    BackHandler(enabled = request != null, onBack = onDismiss)
    val spec = tween<Float>(NatjangMotion.SHEET_MILLIS, easing = NatjangMotion.settle)
    AnimatedVisibility(request != null, Modifier.matchParentSize(), enter = fadeIn(spec), exit = fadeOut(spec)) {
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.18f))
                .clickable(interactionSource = null, indication = null, onClickLabel = "닫기", onClick = onDismiss),
        )
    }
    AnimatedVisibility(
        request != null,
        Modifier.align(Alignment.BottomCenter),
        enter = slideInVertically(tween(NatjangMotion.SHEET_MILLIS, easing = NatjangMotion.settle)) { it },
        exit = slideOutVertically(tween(NatjangMotion.SHEET_MILLIS, easing = NatjangMotion.settle)) { it },
    ) {
        shown?.let { SheetPanel(onDismiss) { content(it) } }
    }
}

@Composable
private fun SheetPanel(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    var dragY by remember { mutableFloatStateOf(0f) }
    val dragState = rememberDraggableState { delta -> dragY = (dragY + delta).coerceAtLeast(0f) }
    val maxBody = with(density) { (LocalWindowInfo.current.containerSize.height * 0.6f).toDp() }
    Column(
        Modifier
            .offset { IntOffset(0, dragY.roundToInt()) }
            .fillMaxWidth()
            .shadow(12.dp, RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp))
            .background(Natjang.colors.raised, RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp))
            .clickable(interactionSource = null, indication = null) {}
            .navigationBarsPadding()
            .imePadding(),
    ) {
        // 목록 스크롤과 입력을 막지 않도록 끌기는 손잡이와 제목 줄에서만 시작한다.
        Column(
            Modifier
                .fillMaxWidth()
                .draggable(
                    state = dragState,
                    orientation = Orientation.Vertical,
                    onDragStopped = { velocity ->
                        val far = dragY > with(density) { SheetCloseDistance.toPx() }
                        val fast = velocity > with(density) { SheetCloseVelocity.toPx() }
                        if (far || fast) {
                            onDismiss()
                        } else {
                            scope.launch { animate(dragY, 0f) { value, _ -> dragY = value } }
                        }
                    },
                ),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                Modifier
                    .padding(top = 8.dp)
                    .size(width = 36.dp, height = 4.dp)
                    .background(Natjang.colors.line, RoundedCornerShape(2.dp)),
            )
            Box(Modifier.height(4.dp))
        }
        Column(
            Modifier
                .heightIn(max = maxBody)
                .verticalScroll(rememberScrollState())
                .padding(bottom = 16.dp),
        ) {
            content()
        }
    }
}

@Composable
private fun SheetTitle(text: String) {
    Text(text, Modifier.padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 8.dp), style = NatjangType.sectionTitle, color = Natjang.colors.ink)
}

@Composable
private fun TwoButtons(content: @Composable RowScope.(Modifier) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = 20.dp, end = 20.dp, top = 20.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        content(Modifier.weight(1f).height(44.dp))
    }
}

/** 고른 사진을 넣을 앨범 고르기. 맨 위 "새 앨범"은 이름을 받는 시트로 바꾼다. */
@Composable
fun AddToAlbumSheet(
    items: List<MediaItem>,
    albums: List<AppAlbum>,
    thumbnails: ThumbnailLoader,
    onNewAlbum: () -> Unit,
    onPick: (AppAlbum) -> Unit,
) {
    SheetTitle("${items.size}장을 앨범에 추가")
    SheetRow(onClick = onNewAlbum) {
        Box(
            Modifier
                .size(40.dp)
                .clip(Natjang.shape)
                .background(Natjang.colors.sunken),
            contentAlignment = Alignment.Center,
        ) {
            Image(painterResource(R.drawable.natjang_plus), contentDescription = null, modifier = Modifier.size(20.dp), colorFilter = ColorFilter.tint(Natjang.colors.accent))
        }
        Text("새 앨범", Modifier.padding(start = 12.dp), style = NatjangType.rowTitle, color = Natjang.colors.accent)
    }
    albums.forEach { album ->
        SheetRow(onClick = { onPick(album) }) {
            Cover(album.items.firstOrNull(), thumbnails, sizePx = 120, modifier = Modifier.size(40.dp))
            Text(album.name, Modifier.weight(1f).padding(start = 12.dp), style = NatjangType.rowTitle, color = Natjang.colors.ink, maxLines = 1)
            Text("${album.items.size}", style = NatjangType.caption, color = Natjang.colors.muted)
        }
    }
}

@Composable
private fun SheetRow(onClick: () -> Unit, content: @Composable RowScope.() -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(56.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        content()
    }
}

/**
 * 새 앨범 이름 받기. 같은 이름이 이미 있으면 만들기를 막는다. [takenNames]는 지금 있는 앨범 이름이다.
 * 저장소에서도 이름이 겹치면 거절하므로, 그 사이 다른 곳에서 같은 이름을 만들어도 두 개가 생기지 않는다.
 */
@Composable
fun NewAlbumSheet(takenNames: Set<String>, onCancel: () -> Unit, onCreate: (String) -> Unit) {
    val name = remember { TextFieldState() }
    val trimmed = name.text.toString().trim()
    val taken = trimmed in takenNames
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    SheetTitle("새 앨범")
    Column(Modifier.padding(horizontal = 20.dp)) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(44.dp)
                .clip(Natjang.shape)
                .background(Natjang.colors.sunken)
                .padding(horizontal = 12.dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            if (name.text.isEmpty()) Text("앨범 이름", style = NatjangType.body, color = Natjang.colors.faint)
            BasicTextField(
                state = name,
                inputTransformation = {
                    if (length > ALBUM_NAME_MAX) delete(ALBUM_NAME_MAX, length)
                },
                lineLimits = TextFieldLineLimits.SingleLine,
                textStyle = NatjangType.body.copy(color = Natjang.colors.ink),
                cursorBrush = SolidColor(Natjang.colors.accent),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                onKeyboardAction = {
                    val currentName = name.text.toString().trim()
                    if (currentName.isNotEmpty() && currentName !in takenNames) onCreate(currentName)
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focus)
                    .semantics { contentDescription = "앨범 이름" },
            )
        }
        Text(
            if (taken) "같은 이름의 앨범이 있습니다" else "",
            Modifier
                .padding(top = 6.dp)
                .heightIn(min = 18.dp),
            style = NatjangType.small,
            color = Natjang.colors.danger,
        )
    }
    TwoButtons { modifier ->
        QuietButton("취소", onCancel, modifier)
        AccentButton("만들기", { onCreate(trimmed) }, modifier, enabled = trimmed.isNotEmpty() && !taken)
    }
}

/** 영구 삭제 확인. 시스템도 한 번 더 묻는다(미디어 관리를 허용했으면 묻지 않는다). */
@Composable
fun PurgeSheet(count: Int, onCancel: () -> Unit, onConfirm: () -> Unit) {
    SheetTitle("영구 삭제")
    Text(
        "${count}개 항목을 영구 삭제합니다. 삭제하면 되살릴 수 없습니다.",
        Modifier.padding(horizontal = 20.dp),
        style = NatjangType.body,
        color = Natjang.colors.muted,
    )
    TwoButtons { modifier ->
        QuietButton("취소", onCancel, modifier)
        AccentButton("영구 삭제", onConfirm, modifier, danger = true)
    }
}

/**
 * 미디어 관리 허용 안내(docs/research.md#개발-스택의 확인 창 행). 처음 휴지통 요청 때 한 번만 보인다.
 * 허용하면 휴지통으로 옮기거나 되돌릴 때 확인 창이 뜨지 않고 5초 동안 실행 취소할 수 있다.
 */
@Composable
fun ManageMediaSheet(onContinue: () -> Unit, onOpenSettings: () -> Unit) {
    SheetTitle("확인 창 없이 휴지통으로 옮기기")
    Text(
        "설정에서 이 앱의 '미디어 관리'를 허용하면 휴지통으로 옮기거나 되돌릴 때 확인 창이 뜨지 않고, 5초 동안 실행 취소할 수 있습니다.",
        Modifier.padding(horizontal = 20.dp),
        style = NatjangType.body,
        color = Natjang.colors.muted,
    )
    TwoButtons { modifier ->
        QuietButton("확인 창으로 계속", onContinue, modifier)
        AccentButton("설정 열기", onOpenSettings, modifier)
    }
}

/** 알림 띠 하나. [undo]가 있으면 5초 동안 실행 취소를 누를 수 있다. */
data class ToastMessage(val text: String, val undo: MediaChange? = null, val key: Long = System.nanoTime())

/** 아래에서 16dp 올라오며 나타나는 짙은 알림 띠(App.tsx의 toast, 300ms). 5초 뒤 저절로 사라진다. */
@Composable
fun BoxScope.ToastLayer(toast: ToastMessage?, onUndo: (MediaChange) -> Unit, onTimeout: () -> Unit) {
    val shown = rememberLastNonNull(toast)
    LaunchedEffect(toast) {
        if (toast != null) {
            kotlinx.coroutines.delay(NatjangMotion.TOAST_SHOWN_MILLIS)
            onTimeout()
        }
    }
    val spec = tween<Float>(NatjangMotion.TOAST_MILLIS, easing = NatjangMotion.toastEasing)
    val slide = tween<IntOffset>(NatjangMotion.TOAST_MILLIS, easing = NatjangMotion.toastEasing)
    val density = LocalDensity.current
    val rise = with(density) { 16.dp.roundToPx() }
    AnimatedVisibility(
        toast != null,
        Modifier
            .align(Alignment.BottomCenter)
            .navigationBarsPadding()
            .padding(start = 12.dp, end = 12.dp, bottom = 124.dp),
        enter = fadeIn(spec) + slideInVertically(slide) { rise },
        exit = fadeOut(spec) + slideOutVertically(slide) { rise },
    ) {
        val message = shown ?: return@AnimatedVisibility
        Row(
            Modifier
                .widthIn(max = 360.dp)
                .shadow(12.dp, Natjang.shape)
                .background(Natjang.inverse, Natjang.shape)
                .padding(start = 16.dp, end = 8.dp)
                .heightIn(min = 44.dp)
                .semantics { contentDescription = message.text },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(message.text, Modifier.weight(1f, fill = false).padding(vertical = 10.dp), style = NatjangType.bar, color = Color.White)
            val undo = message.undo
            if (undo != null) {
                Box(
                    Modifier
                        .padding(start = 12.dp)
                        .height(32.dp)
                        .clickable(role = Role.Button) { onUndo(undo) }
                        .padding(horizontal = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("실행 취소", style = NatjangType.headerAction.copy(fontSize = NatjangType.bar.fontSize), color = Natjang.accentOnStage)
                }
            }
        }
    }
}

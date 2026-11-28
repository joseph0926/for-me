package dev.forme.gallery.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.exoplayer.ExoPlayer
import dev.forme.gallery.R
import dev.forme.gallery.library.Labels
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.MediaKind
import dev.forme.gallery.library.viewerIndexAfterChange
import kotlinx.coroutines.launch
import java.time.Instant
import androidx.annotation.DrawableRes
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.IntOffset
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import kotlin.math.max
import kotlin.math.min
import java.time.ZoneId

/** 이만큼 끌거나 이보다 빠르게 던지고 놓으면 닫는다(화면 레퍼런스 Viewer.tsx의 110px, 700px/s). */
private val DismissDistance = 110.dp
private val DismissVelocity = 700.dp

/** 칸에서 사진 보기로 커지고 칸으로 돌아가는 스프링(화면 레퍼런스 motion.ts의 photoSpring: 약 260ms, 튕김 없음) */
private const val PHOTO_SPRING_STIFFNESS = 584f

/** 커지기 시작하거나 돌아갈 칸 */
private data class TileMorph(val id: Long, val tile: Rect)

/** 위아래로 끌 때 하는 일. 확대한 장에서는 아무것도 하지 않고(사진을 옮기기만 한다) 손가락 방향으로 정한다. */
private enum class DragMode { NONE, UNDECIDED, DISMISS, PEEK, CLOSE_INFO }

/** 위로 올려 정보를 열거나 정보를 아래로 끌어 닫는 거리(화면 레퍼런스 Viewer.tsx의 50px) */
private val InfoDragDistance = 50.dp

/** 아래 단추 줄과 위 막대의 높이(화면 레퍼런스 Viewer.tsx의 bottomBar, topBar) */
private val BottomBarHeight = 60.dp
private val TopBarHeight = 52.dp

/** 사진 보기 아래 단추 줄의 동작. 보관함에서 열었으면 즐겨찾기와 휴지통, 최근 삭제됨에서 열었으면 복구와 영구 삭제다. */
class ViewerActions(
    val onFavorite: (MediaItem, Boolean) -> Unit,
    val onTrash: (MediaItem) -> Unit,
    val onRestore: (MediaItem) -> Unit,
    val onPurge: (MediaItem) -> Unit,
)

/**
 * 사진 보기. 검은 바탕에 한 장씩 두고 좌우로 넘긴다. 한 번 누르면 위 막대와 시스템 막대를 숨기거나 보이고,
 * 확대하지 않은 장을 아래로 끌면 작아지며 바탕이 옅어지고 충분히 끌면 닫힌다(화면 레퍼런스 "낱장"의 Viewer.tsx).
 * 보던 항목은 [shownId]로 위에 알려 화면을 돌려도 같은 장에서 다시 연다.
 * 누른 칸 자리에서 사진이 커지고 닫을 때 그 칸으로 돌아간다. [tileBounds]는 지금 화면에 보이는 칸의 창 기준 자리이고,
 * 칸이 화면 밖이면 null이다. 그때는 제자리에서 나타나고 줄며 옅어진다.
 * 아래 단추 줄은 즐겨찾기, 정보, 휴지통이고 [trash](최근 삭제됨에서 연 경우)면 복구와 영구 삭제다. 사진을 위로 올리거나
 * 정보 단추를 누르면 아래에서 정보가 올라오고, 사진은 위 막대와 정보 사이로 작아진다.
 */
@Composable
fun Viewer(
    items: List<MediaItem>,
    shownId: Long,
    onShownChange: (Long) -> Unit,
    onClose: () -> Unit,
    labels: Labels,
    zone: ZoneId,
    thumbnails: ThumbnailLoader,
    tileBounds: (Long) -> Rect?,
    trash: Boolean,
    actions: ViewerActions,
) {
    val pagerState = rememberPagerState(
        initialPage = items.indexOfFirst { it.id == shownId }.coerceAtLeast(0),
        pageCount = { items.size },
    )
    val latestItems by rememberUpdatedState(items)
    val reportShown by rememberUpdatedState(onShownChange)
    var zoomed by remember { mutableStateOf(false) }
    var chrome by rememberSaveable { mutableStateOf(true) }
    var info by rememberSaveable { mutableStateOf(false) }

    // 다른 앱이 사진을 지우거나 찍어 목록이 바뀌면, 보던 항목의 새 자리로 옮기거나 그 자리에 온 항목을 보여 준다.
    LaunchedEffect(items) {
        val index = viewerIndexAfterChange(items, shownId, pagerState.currentPage)
        if (index == null) {
            onClose()
            return@LaunchedEffect
        }
        if (index != pagerState.currentPage) pagerState.scrollToPage(index)
        reportShown(items[index].id)
    }
    LaunchedEffect(pagerState) {
        snapshotFlow { pagerState.settledPage }.collect { page ->
            zoomed = false
            latestItems.getOrNull(page)?.let { reportShown(it.id) }
        }
    }

    val player = rememberViewerPlayer()
    val scope = rememberCoroutineScope()
    val appear = remember { Animatable(0f) }
    var closing by remember { mutableStateOf(false) }
    var dragY by remember { mutableFloatStateOf(0f) }
    var chromeBeforeDrag by remember { mutableStateOf(true) }
    var dragMode by remember { mutableStateOf(DragMode.NONE) }

    // 사진 비율을 모르면 칸을 덮은 모습에서 이을 수 없으므로 칸에서 커지지 않는다.
    fun morphFor(id: Long): TileMorph? {
        val item = latestItems.firstOrNull { it.id == id } ?: return null
        if (item.width <= 0 || item.height <= 0) return null
        return tileBounds(id)?.let { TileMorph(id, it) }
    }

    // 열 때는 누른 칸에서, 닫을 때는 그때 보던 장의 칸으로. 칸이 보이지 않으면 null이고 제자리에서 옅어진다.
    var morph by remember { mutableStateOf(morphFor(shownId)) }
    val appearSpec: AnimationSpec<Float> = spring(dampingRatio = 1f, stiffness = PHOTO_SPRING_STIFFNESS)
    LaunchedEffect(Unit) { appear.animateTo(1f, appearSpec) }

    fun close() {
        if (closing) return
        closing = true
        player.pause()
        // 정보를 연 채 닫으면 사진이 칸과 다른 자리에 있으므로 칸으로 돌아가지 않고 제자리에서 옅어진다.
        morph = if (info) null else latestItems.getOrNull(pagerState.currentPage)?.let { morphFor(it.id) }
        info = false
        // 끌다가 닫으면 손가락을 따라 내려간 자리에서 칸으로 돌아간다.
        scope.launch { animate(dragY, 0f, animationSpec = appearSpec) { value, _ -> dragY = value } }
        scope.launch {
            appear.animateTo(0f, appearSpec)
            onClose()
        }
    }
    BackHandler(enabled = !closing) { close() }
    ViewerSystemBars(visible = chrome && !closing)

    val density = LocalDensity.current
    val windowSize = LocalWindowInfo.current.containerSize
    val widthPx = windowSize.width.coerceAtLeast(1)
    val heightPx = windowSize.height.coerceAtLeast(1)
    val dragProgress = (dragY.coerceAtLeast(0f) / (heightPx * 0.6f)).coerceIn(0f, 1f)
    val dragState = rememberDraggableState { delta ->
        if (dragMode == DragMode.UNDECIDED) {
            dragMode = if (delta > 0) DragMode.DISMISS else DragMode.PEEK
            if (dragMode == DragMode.DISMISS) {
                chromeBeforeDrag = chrome
                chrome = false
            }
        }
        if (dragMode != DragMode.NONE) dragY += delta
    }
    val insets = WindowInsets.systemBars.asPaddingValues()
    val infoHeight = with(density) { (heightPx * 0.46f).toDp() }
    // 정보를 열면 사진을 위 막대와 정보 사이에 넣는다(화면 레퍼런스 Viewer.tsx의 area). 0에서 1로 300ms에 바뀐다.
    val infoFraction by animateFloatAsState(
        if (info) 1f else 0f,
        tween(NatjangMotion.SHEET_MILLIS, easing = NatjangMotion.settle),
        label = "info-area",
    )
    val pageInsets = PaddingValues(
        start = 12.dp * infoFraction,
        end = 12.dp * infoFraction,
        top = (insets.calculateTopPadding() + TopBarHeight + 8.dp) * infoFraction,
        bottom = (insets.calculateBottomPadding() + BottomBarHeight + infoHeight + 12.dp) * infoFraction,
    )

    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = appear.value * (1f - dragProgress * 0.85f) }
                .background(Color.Black),
        )
        HorizontalPager(
            state = pagerState,
            key = { latestItems[it].id },
            pageSpacing = 16.dp,
            beyondViewportPageCount = 1,
            modifier = Modifier
                .fillMaxSize()
                // 확대한 동안에도 켜 둔다. 사진이 세로로 더 옮겨 갈 곳이 없으면 아무도 끌기를 받지 않아,
                // 손가락을 뗄 때 한 번 누른 것으로 처리돼 막대가 숨거나 나타났다(2026-11-28 가상 기기 확인).
                .draggable(
                    state = dragState,
                    orientation = Orientation.Vertical,
                    enabled = !closing,
                    onDragStarted = {
                        dragMode = when {
                            zoomed -> DragMode.NONE
                            info -> DragMode.CLOSE_INFO
                            else -> DragMode.UNDECIDED
                        }
                    },
                    onDragStopped = { velocity ->
                        val mode = dragMode
                        dragMode = DragMode.NONE
                        val infoDistance = with(density) { InfoDragDistance.toPx() }
                        when (mode) {
                            DragMode.NONE, DragMode.UNDECIDED -> return@draggable
                            DragMode.CLOSE_INFO -> {
                                if (dragY > infoDistance) info = false
                                dragY = 0f
                                return@draggable
                            }
                            DragMode.PEEK -> {
                                if (dragY < -infoDistance) info = true
                                animate(dragY, 0f, initialVelocity = velocity, animationSpec = spring()) { value, _ -> dragY = value }
                                return@draggable
                            }
                            DragMode.DISMISS -> Unit
                        }
                        val far = dragY > with(density) { DismissDistance.toPx() }
                        val fast = velocity > with(density) { DismissVelocity.toPx() }
                        // 멀리 끌었어도 놓는 순간 위로 되돌리는 중이면 닫지 않는다. 판정은 놓는 순간의 방향을 따른다.
                        if (fast || (far && velocity >= 0f)) {
                            close()
                        } else {
                            chrome = chromeBeforeDrag
                            // 손가락의 속도를 이어받아 돌아온다.
                            animate(dragY, 0f, initialVelocity = velocity, animationSpec = spring()) { value, _ -> dragY = value }
                        }
                    },
                )
                .graphicsLayer {
                    // 칸에서 커지는 장은 GrowFromTile이 움직이므로 여기서는 옅게 하거나 줄이지 않는다.
                    val growing = morph != null
                    val enter = when {
                        growing -> 1f
                        // 칸이 보이지 않으면 0.96배에서 나타나고 0.92배로 줄며 사라진다(화면 레퍼런스 Viewer.tsx).
                        closing -> 0.92f + 0.08f * appear.value
                        else -> 0.96f + 0.04f * appear.value
                    }
                    // 위로 올릴 때는 손가락의 절반만 따라온다. 정보를 연 채 끌 때는 사진을 움직이지 않는다.
                    translationY = when {
                        dragMode == DragMode.CLOSE_INFO -> 0f
                        dragY < 0 -> dragY * 0.5f
                        else -> dragY
                    }
                    scaleX = (1f - dragProgress * 0.35f) * enter
                    scaleY = scaleX
                    alpha = if (growing) 1f else appear.value
                },
        ) { page ->
            val item = items[page]
            val current = page == pagerState.settledPage
            val pageModifier = Modifier
                .padding(pageInsets)
                .semantics { contentDescription = accessibleLabel(item, labels, zone) }
            val tile = morph?.takeIf { it.id == item.id }?.tile
            GrowFromTile(tile, item, windowSize, progress = { appear.value }) {
                when (item.kind) {
                    MediaKind.PHOTO -> PhotoPage(
                        item = item,
                        // 보관함에서 이미 읽은 썸네일(크게 둔 칸 또는 격자 칸)이 있으면 원본을 읽는 동안 먼저 보인다.
                        preview = thumbnails.cached(item, widthPx) ?: thumbnails.cached(item, widthPx / 3),
                        current = current,
                        onTap = { if (info) info = false else chrome = !chrome },
                        onZoomedChange = { if (current) zoomed = it },
                        modifier = pageModifier,
                    )
                    MediaKind.VIDEO -> VideoPage(
                        item = item,
                        player = player,
                        current = current,
                        controlsVisible = chrome && !closing && !info,
                        thumbnails = thumbnails,
                        onTap = { if (info) info = false else chrome = !chrome },
                        controlsBottom = BottomBarHeight + 8.dp,
                        modifier = pageModifier,
                    )
                }
            }
        }
        val shown = items.getOrNull(pagerState.currentPage)
        AnimatedVisibility(
            visible = chrome && !closing && shown != null,
            enter = fadeIn(tween(NatjangMotion.QUICK_MILLIS)),
            exit = fadeOut(tween(NatjangMotion.QUICK_MILLIS)),
            modifier = Modifier.align(Alignment.TopCenter),
        ) {
            // 위 막대는 닫기와 날짜만 둔다. 시각과 파일 정보는 정보 화면에서 본다(화면 레퍼런스 r5).
            val date = shown?.let { Instant.ofEpochMilli(it.takenAtMillis).atZone(zone).toLocalDate() }
            TopBar(title = date?.let(labels::day).orEmpty(), onClose = ::close)
        }
        val sheetSpec = tween<IntOffset>(NatjangMotion.SHEET_MILLIS, easing = NatjangMotion.settle)
        AnimatedVisibility(
            visible = info && !closing && shown != null,
            enter = slideInVertically(sheetSpec) { it },
            exit = slideOutVertically(sheetSpec) { it },
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = insets.calculateBottomPadding() + BottomBarHeight),
        ) {
            val current = rememberLastShown(shown)
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(infoHeight)
                    .background(Natjang.colors.raised, RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp)),
            ) {
                current?.let { InfoPanel(it, labels, zone) }
            }
        }
        AnimatedVisibility(
            visible = (chrome || info) && !closing && shown != null,
            enter = fadeIn(tween(NatjangMotion.QUICK_MILLIS)),
            exit = fadeOut(tween(NatjangMotion.QUICK_MILLIS)),
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            val current = rememberLastShown(shown) ?: return@AnimatedVisibility
            BottomBar(item = current, trash = trash, infoOpen = info, onInfo = { info = !info }, actions = actions)
        }
    }
}

/** 사라지는 움직임 동안 마지막 장을 보이기 위해 마지막으로 받은 null이 아닌 항목을 돌려준다(화면 상태가 아닌 그리기용 기억). */
@Composable
private fun rememberLastShown(item: MediaItem?): MediaItem? {
    val last = remember { arrayOfNulls<MediaItem>(1) }
    if (item != null) last[0] = item
    return last[0]
}

/** 사진 보기 맨 아래 단추 줄(화면 레퍼런스 r1). 공유는 휴대폰 공유 창에 기대므로 두지 않았다. */
@Composable
private fun BottomBar(item: MediaItem, trash: Boolean, infoOpen: Boolean, onInfo: () -> Unit, actions: ViewerActions) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(Color.Black.copy(alpha = 0.7f))
            .navigationBarsPadding()
            .height(BottomBarHeight)
            .padding(top = 6.dp),
        horizontalArrangement = Arrangement.SpaceAround,
        verticalAlignment = Alignment.Top,
    ) {
        if (trash) {
            BarButton(R.drawable.natjang_restore, "복구") { actions.onRestore(item) }
            BarButton(R.drawable.natjang_trash, "영구 삭제") { actions.onPurge(item) }
        } else {
            BarButton(
                if (item.favorite) R.drawable.natjang_heart_filled else R.drawable.natjang_heart,
                if (item.favorite) "즐겨찾기 해제" else "즐겨찾기",
                active = item.favorite,
            ) { actions.onFavorite(item, !item.favorite) }
            BarButton(R.drawable.natjang_info, "정보", active = infoOpen, onClick = onInfo)
            BarButton(R.drawable.natjang_trash, "휴지통으로 옮기기") { actions.onTrash(item) }
        }
    }
}

@Composable
private fun BarButton(@DrawableRes icon: Int, label: String, active: Boolean = false, onClick: () -> Unit) {
    Box(
        Modifier
            .size(48.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Image(
            painterResource(icon),
            contentDescription = null,
            modifier = Modifier.size(24.dp),
            colorFilter = ColorFilter.tint(if (active) Natjang.accentOnStage else Color.White),
        )
    }
}

/**
 * [tile]이 있으면 [progress]가 0일 때 칸 자리를 덮은 모습에서 1일 때 화면에 맞춘 모습으로 잇는다.
 * 칸은 정사각이고 사진은 비율이 달라서, 둘 사이의 상자로 자르고 그 상자를 덮도록 사진을 키운다(웹의 object-cover).
 * 다 열린 뒤에는 자르지 않는다. 확대한 사진이 화면 맞춤 상자 밖으로 나가야 하기 때문이다.
 */
@Composable
private fun GrowFromTile(tile: Rect?, item: MediaItem, window: IntSize, progress: () -> Float, content: @Composable () -> Unit) {
    if (tile == null) {
        content()
        return
    }
    val fit = fittedBounds(item, window)
    Box(
        Modifier
            .fillMaxSize()
            .graphicsLayer {
                val t = progress()
                clip = t < 1f
                shape = RectangleBetween(tile, fit, t)
            },
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer {
                    val box = lerp(tile, fit, progress())
                    val cover = max(box.width / fit.width, box.height / fit.height)
                    transformOrigin = TransformOrigin(fit.center.x / size.width, fit.center.y / size.height)
                    scaleX = cover
                    scaleY = cover
                    translationX = box.center.x - fit.center.x
                    translationY = box.center.y - fit.center.y
                },
        ) {
            content()
        }
    }
}

/** 사진 비율을 지키며 화면 안에 가장 크게 넣은 상자(화면 레퍼런스 Viewer.tsx의 fit) */
private fun fittedBounds(item: MediaItem, window: IntSize): Rect {
    val scale = min(window.width.toFloat() / item.width, window.height.toFloat() / item.height)
    val width = item.width * scale
    val height = item.height * scale
    val left = (window.width - width) / 2
    val top = (window.height - height) / 2
    return Rect(left, top, left + width, top + height)
}

private class RectangleBetween(private val from: Rect, private val to: Rect, private val fraction: Float) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
        Outline.Rectangle(lerp(from, to, fraction))
}

@Composable
private fun TopBar(title: String, onClose: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.6f), Color.Transparent)))
            .statusBarsPadding()
            .height(TopBarHeight)
            .padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onClose) {
            Image(painterResource(R.drawable.natjang_back), contentDescription = "닫기", modifier = Modifier.size(24.dp))
        }
        Text(
            title,
            modifier = Modifier
                .weight(1f)
                .padding(end = 48.dp),
            textAlign = TextAlign.Center,
            color = Color.White,
            fontSize = 15.sp,
            fontWeight = FontWeight.Bold,
        )
    }
}

/**
 * 사진 보기 동안 쓰는 재생기 하나. 소리는 미디어 용도로 내고, 다른 앱이 소리를 내거나 이어폰을 빼면 멈춘다.
 * 화면이 안 보이게 되면(홈으로 가거나 화면을 끄면) 멈춘다. 백그라운드 재생은 하지 않는다(docs/research.md#개발-스택).
 */
@Composable
private fun rememberViewerPlayer(): ExoPlayer {
    val context = LocalContext.current
    val player = remember {
        ExoPlayer.Builder(context)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                    .build(),
                true,
            )
            .setHandleAudioBecomingNoisy(true)
            .build()
    }
    DisposableEffect(player) { onDispose { player.release() } }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { player.pause() }
    return player
}

/**
 * 검은 바탕 위라 상태 표시줄 글자를 밝게 바꾸고, 막대를 숨길 때는 시스템 막대도 숨긴다.
 * 숨긴 동안 가장자리에서 밀면 잠깐 나타난다. 사진 보기를 닫으면 보관함의 설정으로 돌려놓는다.
 */
@Composable
private fun ViewerSystemBars(visible: Boolean) {
    val view = LocalView.current
    val window = remember(view) { view.context.findActivity()?.window } ?: return
    val controller = remember(window, view) { WindowCompat.getInsetsController(window, view) }
    DisposableEffect(controller) {
        val lightStatus = controller.isAppearanceLightStatusBars
        val lightNavigation = controller.isAppearanceLightNavigationBars
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        onDispose {
            controller.isAppearanceLightStatusBars = lightStatus
            controller.isAppearanceLightNavigationBars = lightNavigation
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
    }
    LaunchedEffect(controller, visible) {
        if (visible) controller.show(WindowInsetsCompat.Type.systemBars()) else controller.hide(WindowInsetsCompat.Type.systemBars())
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

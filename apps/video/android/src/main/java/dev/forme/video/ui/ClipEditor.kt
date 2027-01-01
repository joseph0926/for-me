package dev.forme.video.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.forme.video.ClipRequest
import dev.forme.video.ClipSave
import dev.forme.video.R
import dev.forme.video.player.ClipRange
import dev.forme.video.player.SceneFrames
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.filter
import java.util.Locale

/** 이보다 짧은 구간은 잘못 누른 것으로 보고 만들지 않는다. */
private const val MIN_CLIP_MS = 100L

/** 시작보다 이만큼 앞으로 가야 시작을 다시 고르는 것으로 본다. 시작 장면에 맞추며 생기는 작은 차이는 넘긴다. */
private const val RESTART_MARGIN_MS = 500L

internal data class DraftClip(val id: Int, val range: ClipRange)

internal enum class ClipMark { Start, End }

/** 새 영상에 넣을 구간. 고른 순서대로 이어진다. 같은 구간을 여러 번 넣을 수 있어 번호로 구분한다. */
internal class ClipDraft {
    private var nextId = 0
    private var selectedId by mutableStateOf<Int?>(null)
    var items by mutableStateOf<List<DraftClip>>(emptyList())
        private set
    /** 시작만 고르고 끝을 기다리는 구간. */
    var openStartMs by mutableStateOf<Long?>(null)
        private set

    val ranges: List<ClipRange> get() = items.map { it.range }
    val lengthMs: Long get() = items.sumOf { it.range.lengthMs }
    /** 띠에서 양 끝을 고칠 구간. */
    val selected: DraftClip? get() = items.firstOrNull { it.id == selectedId }

    /** [positionMs]에서 버튼이 할 일. 고른 시작보다 앞으로 가면 시작부터 다시 고른다. */
    fun markAt(positionMs: Long): ClipMark =
        openStartMs.let { if (it == null || positionMs < it - RESTART_MARGIN_MS) ClipMark.Start else ClipMark.End }

    fun start(startMs: Long) {
        openStartMs = startMs
        selectedId = null
    }

    fun canFinish(endMs: Long): Boolean = openStartMs?.let { endMs - it >= MIN_CLIP_MS } ?: false

    fun finish(endMs: Long) {
        val startMs = openStartMs ?: return
        if (!canFinish(endMs)) return
        val clip = DraftClip(nextId++, ClipRange(startMs, endMs))
        items = items + clip
        selectedId = clip.id
        openStartMs = null
    }

    fun cancelStart() {
        openStartMs = null
    }

    fun select(id: Int) {
        selectedId = id
    }

    /** [positionMs]가 든 구간을 고른다. 겹치면 나중에 고른 구간이고, 없으면 고른 것을 푼다. */
    fun selectAt(positionMs: Long) {
        selectedId = items.lastOrNull { positionMs in it.range.startMs..it.range.endMs }?.id
    }

    /** [edge]를 [targetMs]로 옮길 때 구간이 너무 짧아지거나 영상을 벗어나지 않는 시각. 뺀 구간이면 null이다. */
    fun limitEdge(id: Int, edge: ClipEdge, targetMs: Long, durationMs: Long): Long? {
        val range = items.firstOrNull { it.id == id }?.range ?: return null
        return if (edge == ClipEdge.Start) targetMs.coerceIn(0, range.endMs - MIN_CLIP_MS)
        else targetMs.coerceIn(range.startMs + MIN_CLIP_MS, durationMs.coerceAtLeast(range.startMs + MIN_CLIP_MS))
    }

    fun setEdge(id: Int, edge: ClipEdge, edgeMs: Long) {
        items = items.map {
            if (it.id != id) it else it.copy(range = if (edge == ClipEdge.Start) it.range.copy(startMs = edgeMs) else it.range.copy(endMs = edgeMs))
        }
    }

    fun remove(id: Int) {
        items = items.filter { it.id != id }
    }
}

/** 기준 장면에 맞춘 시작 시각이 고른 시각과 다를 수 있어 0.1초까지 보여 준다. */
internal fun formatClipTime(milliseconds: Long): String {
    val tenths = milliseconds.coerceAtLeast(0) / 100
    return formatTime(tenths * 100) + String.format(Locale.ROOT, ".%d", tenths % 10)
}

/** 저장할 곳을 고르는 시스템 창. 실패한 뒤 같은 요청으로 다시 열 수 있다. */
internal class ClipTargetContract : ActivityResultContract<ClipRequest, Uri?>() {
    override fun createIntent(context: Context, input: ClipRequest): Intent =
        Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(input.container.mimeType).putExtra(Intent.EXTRA_TITLE, input.fileName)

    override fun parseResult(resultCode: Int, intent: Intent?): Uri? =
        intent?.data.takeIf { resultCode == android.app.Activity.RESULT_OK }
}

/** 편집 화면이 재생기에 시키는 일. */
internal interface ClipPlayer {
    val positionMs: Long
    val durationMs: Long
    val ended: Boolean
    fun pause()
    fun preview(positionMs: Long)
    fun finishPreview()
}

/**
 * 영상 아래에 띠, 전체 재생바, 고른 구간과 버튼을 둔다. 가로 화면에서는 구간과 버튼을 오른쪽에 모아 영상을 크게 둔다.
 * 영상은 이 화면이 비워 둔 자리에 그리므로 [placeVideo]로 그 자리를 알린다. [findStart]는 담을 수 있는 시작 시각을 찾는다.
 */
@Composable
internal fun ClipEditor(
    draft: ClipDraft, player: ClipPlayer, source: Uri, videoAspect: Float?, landscape: Boolean,
    findStart: suspend (Long) -> Long?, startMissing: () -> Unit, close: () -> Unit, save: () -> Unit,
    placeVideo: (Rect) -> Unit, seekBar: @Composable () -> Unit, transport: @Composable RowScope.() -> Unit, modifier: Modifier,
) {
    val context = LocalContext.current.applicationContext
    val density = LocalDensity.current
    val tileAspect = (videoAspect ?: (16f / 9)).coerceIn(0.56f, 2.4f)
    val frames = remember(source, tileAspect, density) {
        val height = with(density) { STRIP_HEIGHT.roundToPx() }
        SceneFrames(context, source, (height * tileAspect).toInt(), height)
    }
    DisposableEffect(frames) { onDispose { frames.close() } }
    val latestFindStart by rememberUpdatedState(findStart)
    val latestStartMissing by rememberUpdatedState(startMissing)

    // 시작은 파일에서 찾아야 해서 손보다 늦을 수 있다. 밀린 요청은 버리고 마지막 자리만 차례로 반영한다.
    val moves = remember { Channel<EdgeMove>(Channel.CONFLATED) }
    LaunchedEffect(moves) {
        for (move in moves) {
            val limitedMs = draft.limitEdge(move.clipId, move.edge, move.targetMs, player.durationMs)
            val edgeMs = if (limitedMs != null && move.edge == ClipEdge.Start) latestFindStart(limitedMs) else limitedMs
            if (edgeMs != null) {
                draft.setEdge(move.clipId, move.edge, edgeMs)
                player.preview(edgeMs)
            }
            if (move.finished) player.finishPreview()
        }
    }
    // 시작을 찾는 동안 다시 누르면 앞의 조회를 대신한다.
    var startRequest by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(startRequest) {
        val chosenMs = startRequest ?: return@LaunchedEffect
        val startMs = latestFindStart(chosenMs)
        startRequest = null
        if (startMs == null) latestStartMissing() else {
            draft.start(startMs)
            player.preview(startMs)
            player.finishPreview()
        }
    }
    val showAt = { positionMs: Long ->
        player.preview(positionMs)
        player.finishPreview()
    }

    var editorPlace by remember { mutableStateOf<LayoutCoordinates?>(null) }
    val videoSlot = Modifier.onGloballyPositioned { slot ->
        editorPlace?.takeIf { it.isAttached }?.let { placeVideo(it.localBoundingBoxOf(slot)) }
    }
    val timeline = @Composable {
        FilmStrip(frames, tileAspect, player.durationMs, { player.positionMs }, draft,
            moveEdge = { move ->
                player.pause()
                moves.trySend(move)
            },
            scrub = player::preview, finishScrub = player::finishPreview, modifier = Modifier.fillMaxWidth())
        seekBar()
    }
    val actions = @Composable {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            transport()
            MarkButton(draft, player, { startRequest = it }, Modifier.weight(1f).padding(start = 8.dp))
        }
    }
    Box(modifier.onGloballyPositioned { editorPlace = it }) {
        if (landscape) Row(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            Column(Modifier.weight(1f).fillMaxHeight()) {
                Box(Modifier.weight(1f).fillMaxWidth().padding(bottom = 12.dp).then(videoSlot))
                timeline()
            }
            Column(Modifier.width(280.dp).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                ClipEditorHeader(draft, close, save)
                ClipCards(draft, frames, player, landscape, showAt, Modifier.weight(1f).fillMaxWidth())
                actions()
            }
        } else Column(Modifier.fillMaxSize().safeDrawingPadding().padding(16.dp)) {
            ClipEditorHeader(draft, close, save)
            Box(Modifier.weight(1f).fillMaxWidth().padding(vertical = 12.dp).then(videoSlot))
            timeline()
            Spacer(Modifier.height(8.dp))
            ClipCards(draft, frames, player, landscape, showAt, Modifier.fillMaxWidth())
            Spacer(Modifier.height(16.dp))
            actions()
        }
    }
}

@Composable
private fun ClipEditorHeader(draft: ClipDraft, close: () -> Unit, save: () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        VideoIconButton(close, Modifier.size(48.dp)) {
            Icon(painterResource(R.drawable.ic_close), stringResource(R.string.clip_close))
        }
        Column(Modifier.weight(1f).padding(horizontal = 8.dp)) {
            Text(stringResource(R.string.clip_title), maxLines = 1, overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.titleMedium)
            if (draft.items.isNotEmpty()) {
                Text(stringResource(R.string.clip_summary, draft.items.size, formatClipTime(draft.lengthMs)), maxLines = 1,
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Button(save, enabled = draft.items.isNotEmpty(), shape = MaterialTheme.shapes.small) {
            Text(stringResource(R.string.clip_save))
        }
    }
}

/** 재생 위치에서 시작과 끝을 번갈아 고르는 버튼. */
@Composable
private fun MarkButton(draft: ClipDraft, player: ClipPlayer, requestStart: (Long) -> Unit, modifier: Modifier) {
    // 끝까지 재생하면 위치가 처음으로 돌아가므로 영상의 길이를 쓴다.
    val markMs = { if (player.ended) player.durationMs else player.positionMs }
    val mark by remember(draft, player) { derivedStateOf { draft.markAt(markMs()) } }
    val enabled by remember(draft, player) { derivedStateOf { mark == ClipMark.Start || draft.canFinish(markMs()) } }
    Button({ if (mark == ClipMark.Start) requestStart(markMs()) else draft.finish(markMs()) },
        modifier.heightIn(min = 48.dp), enabled = enabled, shape = MaterialTheme.shapes.small,
        contentPadding = PaddingValues(horizontal = 8.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant,
            contentColor = MaterialTheme.colorScheme.onSurface,
            disabledContainerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f))) {
        Text(stringResource(if (mark == ClipMark.Start) R.string.clip_mark_start else R.string.clip_mark_end), maxLines = 1)
    }
}

private val CARD_THUMB_WIDTH = 72.dp
private val CARD_THUMB_HEIGHT = 40.dp

/** 이어질 순서대로 구간의 첫 장면과 끝 장면을 보여 준다. 세로 화면에서는 구간이 없어도 자리를 비워 둬 영상이 움직이지 않는다. */
@Composable
private fun ClipCards(draft: ClipDraft, frames: SceneFrames, player: ClipPlayer, vertical: Boolean,
    showAt: (Long) -> Unit, modifier: Modifier) {
    val scroll = rememberScrollState()
    LaunchedEffect(scroll) {
        // 구간이 늘면 방금 고른 구간을 보여 주고, 뺄 때는 보던 자리에 둔다.
        var previousMax = 0
        snapshotFlow { scroll.maxValue }.filter { it != Int.MAX_VALUE }.collect { max ->
            if (max > previousMax) scroll.scrollTo(max)
            previousMax = max
        }
    }
    val cards = @Composable {
        draft.items.forEachIndexed { index, clip ->
            key(clip.id) {
                ClipCard(index + 1, clip.range.startMs, clip.range.endMs, clip == draft.selected, frames,
                    show = { positionMs ->
                        draft.select(clip.id)
                        showAt(positionMs)
                    }, remove = { draft.remove(clip.id) })
            }
        }
        draft.openStartMs?.let { startMs ->
            val lengthMs by remember(startMs) {
                // 0.1초 단위로만 바꿔 재생 위치가 바뀔 때마다 다시 그리지 않는다.
                derivedStateOf { (player.positionMs - startMs).coerceAtLeast(0) / 100 * 100 }
            }
            ClipCard(draft.items.size + 1, startMs, null, false, frames, showAt, draft::cancelStart, lengthMs)
        }
    }
    if (vertical) Column(modifier.verticalScroll(scroll), verticalArrangement = Arrangement.spacedBy(8.dp)) { cards() }
    else Row(modifier.horizontalScroll(scroll).heightIn(min = 76.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) { cards() }
}

/** [endMs]가 null이면 끝을 기다리는 구간이고 [openLengthMs]가 지금까지의 길이다. */
@Composable
private fun ClipCard(order: Int, startMs: Long, endMs: Long?, chosen: Boolean, frames: SceneFrames,
    show: (Long) -> Unit, remove: () -> Unit, openLengthMs: Long = 0) {
    val colors = MaterialTheme.colorScheme
    Surface(color = colors.surfaceVariant, shape = MaterialTheme.shapes.small,
        border = if (chosen) BorderStroke(2.dp, colors.primary) else null,
        modifier = Modifier.semantics { selected = chosen }) {
        Row(Modifier.padding(4.dp), verticalAlignment = Alignment.CenterVertically) {
            SceneCell(startMs, frames, stringResource(R.string.clip_show_start, order, formatClipTime(startMs)), { show(startMs) })
            Spacer(Modifier.width(2.dp))
            if (endMs != null) SceneCell(endMs, frames, stringResource(R.string.clip_show_end, order, formatClipTime(endMs)),
                { show(endMs) }, lengthMs = endMs - startMs)
            else Box(Modifier.width(CARD_THUMB_WIDTH).height(CARD_THUMB_HEIGHT).align(Alignment.Top)
                .clip(MaterialTheme.shapes.extraSmall).background(Color.Black.copy(alpha = 0.4f))) {
                LengthBadge(openLengthMs, Modifier.align(Alignment.BottomEnd))
            }
            VideoIconButton(remove, Modifier.size(48.dp)) {
                Icon(painterResource(R.drawable.ic_close), stringResource(R.string.clip_remove, order), Modifier.size(18.dp))
            }
        }
    }
}

@Composable
private fun SceneCell(timeMs: Long, frames: SceneFrames, description: String, show: () -> Unit, lengthMs: Long? = null) {
    // 손잡이를 끄는 동안에는 앞 그림을 두고, 멈추면 그 자리의 장면으로 바꾼다.
    var shownMs by remember(frames) { mutableLongStateOf(timeMs) }
    LaunchedEffect(frames, timeMs) {
        if (timeMs != shownMs) delay(200)
        frames.loadAt(timeMs)
        shownMs = timeMs
    }
    Column(Modifier.width(CARD_THUMB_WIDTH).clickable(role = Role.Button, onClick = show)
        .clearAndSetSemantics { contentDescription = description },
        horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().height(CARD_THUMB_HEIGHT).clip(MaterialTheme.shapes.extraSmall).background(Color.Black)) {
            frames.at(shownMs)?.let { Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
            if (lengthMs != null) LengthBadge(lengthMs, Modifier.align(Alignment.BottomEnd))
        }
        Text(formatClipTime(timeMs), maxLines = 1, style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"))
    }
}

@Composable
private fun LengthBadge(lengthMs: Long, modifier: Modifier) {
    Text(formatClipTime(lengthMs), maxLines = 1, color = Color.White,
        style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
        modifier = modifier.padding(2.dp).background(Color.Black.copy(alpha = 0.7f), MaterialTheme.shapes.extraSmall)
            .padding(horizontal = 4.dp))
}

/** 저장하는 동안에는 다른 조작을 막고, 끝나면 새 영상을 바로 열 수 있게 한다. */
@Composable
internal fun ClipSaveDialog(save: ClipSave, cancel: () -> Unit, open: () -> Unit, retry: () -> Unit, dismiss: () -> Unit) {
    when (save) {
        is ClipSave.Running -> AlertDialog(onDismissRequest = {},
            title = {
                // 화면이 꺼져 앱이 뒤로 가면 Android가 복사를 멈출 수 있다.
                val view = LocalView.current
                DisposableEffect(view) {
                    view.keepScreenOn = true
                    onDispose { view.keepScreenOn = false }
                }
                Text(stringResource(R.string.clip_saving, save.percent),
                    style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"))
            },
            text = { LinearProgressIndicator(progress = { save.percent / 100f }, Modifier.fillMaxWidth()) },
            confirmButton = { TextButton(cancel) { Text(stringResource(R.string.clip_cancel)) } })
        is ClipSave.Saved -> AlertDialog(onDismissRequest = dismiss,
            title = { Text(stringResource(R.string.clip_saved), style = MaterialTheme.typography.titleMedium) },
            confirmButton = { TextButton(open) { Text(stringResource(R.string.clip_open)) } },
            dismissButton = { TextButton(dismiss) { Text(stringResource(R.string.clip_dismiss)) } })
        // 고른 구간은 편집 화면에 그대로 있다. 닫지 않고도 저장할 곳부터 다시 고른다.
        is ClipSave.Failed -> AlertDialog(onDismissRequest = dismiss,
            text = { Text(stringResource(save.message), Modifier.semantics { liveRegion = LiveRegionMode.Polite }) },
            confirmButton = { TextButton(retry) { Text(stringResource(R.string.clip_save_again)) } },
            dismissButton = { TextButton(dismiss) { Text(stringResource(R.string.clip_dismiss)) } })
    }
}

@Composable
internal fun ClipNotice(message: Int, dismiss: () -> Unit) {
    AlertDialog(onDismissRequest = dismiss,
        text = { Text(stringResource(message), Modifier.semantics { liveRegion = LiveRegionMode.Polite }) },
        confirmButton = { TextButton(dismiss) { Text(stringResource(R.string.clip_dismiss)) } })
}

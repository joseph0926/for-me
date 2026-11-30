package dev.forme.gallery.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsIgnoringVisibility
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import dev.forme.gallery.R
import dev.forme.gallery.library.Labels
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.MediaKind
import java.time.Instant
import java.time.ZoneId

/** 지금 화면에 놓인 칸의 창 기준 자리. 사진 보기가 그 칸에서 커지고 그 칸으로 돌아갈 때 쓴다. */
class TileBounds {
    private val bounds = HashMap<Long, Rect>()

    fun put(id: Long, rect: Rect) {
        bounds[id] = rect
    }

    fun remove(id: Long) {
        bounds.remove(id)
    }

    /** 칸이 화면 위아래 끝에 겨우 걸쳐 있거나 화면 밖이면 null */
    fun visible(id: Long, windowHeight: Float, marginPx: Float): Rect? =
        bounds[id]?.takeIf { it.bottom > marginPx && it.top < windowHeight - marginPx }
}

/** 칸이 화면에 놓이는 동안 자리를 적어 두고, 화면 밖으로 나가 사라지면 지운다. */
@Composable
fun TrackTileBounds(id: Long, tileBounds: TileBounds) {
    DisposableEffect(id, tileBounds) { onDispose { tileBounds.remove(id) } }
}

fun Modifier.tileBounds(id: Long, tileBounds: TileBounds): Modifier =
    onGloballyPositioned { coordinates -> tileBounds.put(id, Rect(coordinates.positionInWindow(), coordinates.size.toSize())) }

/** 칸의 읽기 이름: "사진, 11월 28일 오전 9:00". 사진 보기의 장에도 같은 이름을 붙인다. */
internal fun accessibleLabel(item: MediaItem, labels: Labels, zone: ZoneId): String {
    val taken = Instant.ofEpochMilli(item.takenAtMillis).atZone(zone)
    val kind = if (item.kind == MediaKind.VIDEO) "동영상" else "사진"
    return "$kind, ${labels.day(taken.toLocalDate())} ${Labels.time(taken.toLocalTime())}"
}

/** 칸이 고르기 중에 어떤 상태인지. 고르기 중이 아니면 [OFF]다. */
enum class TileSelection { OFF, UNSELECTED, SELECTED }

/**
 * 격자 칸 하나의 몸체(Tile.tsx). 누르면 사진 보기를 열거나(고르기 중이면 고르거나 풀고), 길게 누르면 고르기를 시작한다.
 * 고른 칸은 사진이 0.86배로 줄고 왼쪽 위에 강조색 체크 원이 생긴다. 누른 칸에 물결 표시는 두지 않는다.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun SelectableTile(
    item: MediaItem,
    selection: TileSelection,
    tileBounds: TileBounds,
    label: String,
    onTap: () -> Unit,
    onLongPress: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    TrackTileBounds(item.id, tileBounds)
    val scale by animateFloatAsState(
        if (selection == TileSelection.SELECTED) 0.86f else 1f,
        tween(NatjangMotion.QUICK_MILLIS, easing = NatjangMotion.settle),
        label = "tile-selected",
    )
    Box(
        modifier
            .tileBounds(item.id, tileBounds)
            .combinedClickable(interactionSource = null, indication = null, onLongClickLabel = "고르기", onLongClick = onLongPress, onClick = onTap)
            .semantics {
                contentDescription = label
                if (selection != TileSelection.OFF) selected = selection == TileSelection.SELECTED
            },
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                },
        ) {
            content()
        }
        if (selection != TileSelection.OFF) {
            CheckMark(selection == TileSelection.SELECTED, Modifier.align(Alignment.TopStart).padding(6.dp))
        }
    }
}

/** 고르기 중 칸 왼쪽 위의 원: 고르면 강조색에 체크, 안 고르면 빈 원. 흰 테두리와 그림자로 밝은 사진에서도 보인다. */
@Composable
private fun CheckMark(selected: Boolean, modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(22.dp)
            .shadow(2.dp, CircleShape)
            .background(if (selected) Natjang.colors.accent else Color.Black.copy(alpha = 0.15f), CircleShape)
            .border(1.5.dp, Color.White, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (selected) {
            Image(
                painterResource(R.drawable.natjang_check),
                contentDescription = null,
                modifier = Modifier.size(14.dp),
                colorFilter = ColorFilter.tint(Natjang.colors.accentInk),
            )
        }
    }
}

/** 동영상 칸 오른쪽 위의 재생 길이와 재생 기호 */
@Composable
fun BoxScope.VideoBadge(item: MediaItem) {
    if (item.kind != MediaKind.VIDEO) return
    Row(
        Modifier
            .align(Alignment.TopEnd)
            .padding(6.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(Labels.duration(item.durationMillis), style = NatjangType.duration)
        Image(painterResource(R.drawable.natjang_play), contentDescription = null, modifier = Modifier.size(11.dp))
    }
}

/** 고르기 동작 */
data class SelectionHeaderState(val count: Int, val onCancel: () -> Unit)

/**
 * 화면 맨 위 머리줄(ScreenHeader.tsx). 평소에는 큰 제목, 개수와 오른쪽 단추, 고르기 중에는 취소와 고른 장수를 보인다.
 * [onBack]이 있으면 제목 위에 뒤로 단추를 둔다.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScreenHeader(
    title: String,
    subtitle: String? = null,
    selecting: SelectionHeaderState? = null,
    onSelect: (() -> Unit)? = null,
    onBack: (() -> Unit)? = null,
    showWordmark: Boolean = false,
    trailing: (@Composable () -> Unit)? = null,
) {
    // 사진 보기에서 시스템 막대를 숨겨도 뒤에 있는 목록의 높이는 유지한다.
    val statusBars = WindowInsets.statusBarsIgnoringVisibility
    if (selecting != null) {
        Row(
            Modifier
                .fillMaxWidth()
                .background(Natjang.colors.surface)
                .windowInsetsPadding(statusBars)
                .height(56.dp)
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier
                    .height(40.dp)
                    .clickable(role = Role.Button, onClick = selecting.onCancel),
                contentAlignment = Alignment.Center,
            ) {
                Text("취소", style = NatjangType.action, color = Natjang.colors.accent)
            }
            Text(
                if (selecting.count > 0) "${selecting.count}장 선택됨" else "항목 선택",
                Modifier.weight(1f),
                style = NatjangType.headerAction,
                color = Natjang.colors.ink,
                textAlign = TextAlign.Center,
            )
            Box(Modifier.width(32.dp))
        }
        return
    }
    Column(
        Modifier
            .fillMaxWidth()
            .background(Natjang.colors.surface)
            .windowInsetsPadding(statusBars)
            .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 10.dp),
    ) {
        if (onBack != null) {
            Box(
                Modifier
                    .padding(bottom = 2.dp)
                    .size(36.dp)
                    .clip(Natjang.shape)
                    .clickable(onClickLabel = "뒤로", onClick = onBack),
                contentAlignment = Alignment.CenterStart,
            ) {
                Image(
                    painterResource(R.drawable.natjang_back),
                    contentDescription = "뒤로",
                    modifier = Modifier.size(24.dp),
                    colorFilter = ColorFilter.tint(Natjang.colors.ink),
                )
            }
        }
        Row(verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                if (showWordmark) {
                    Image(
                        painterResource(R.drawable.stillfold_logo),
                        contentDescription = title,
                        modifier = Modifier.size(width = 120.dp, height = 36.dp),
                        colorFilter = if (isSystemInDarkTheme()) ColorFilter.tint(Natjang.colors.accent) else null,
                    )
                } else {
                    Text(title, style = NatjangType.screenTitle, color = Natjang.colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (subtitle != null) {
                    Text(subtitle, Modifier.padding(top = 2.dp), style = NatjangType.subtitle, color = Natjang.colors.muted)
                }
            }
            Row(Modifier.padding(bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                trailing?.invoke()
                if (onSelect != null) {
                    Box(
                        Modifier
                            .padding(start = 4.dp)
                            .height(32.dp)
                            .clip(Natjang.shape)
                            .background(Natjang.colors.sunken)
                            .clickable(role = Role.Button, onClick = onSelect)
                            .padding(horizontal = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("선택", style = NatjangType.unit, color = Natjang.colors.ink)
                    }
                }
            }
        }
    }
}

/** 빈 상태와 권한 안내: 선 아이콘, 할 일을 먼저 말하는 한 줄, 필요하면 단추 하나(EmptyState.tsx) */
@Composable
fun EmptyState(icon: Int, text: String, action: String? = null, onAction: (() -> Unit)? = null) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(start = 32.dp, end = 32.dp, top = 80.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Image(painterResource(icon), contentDescription = null, modifier = Modifier.size(32.dp), colorFilter = ColorFilter.tint(Natjang.colors.faint))
        Text(text, Modifier.padding(top = 12.dp), style = NatjangType.body, color = Natjang.colors.muted, textAlign = TextAlign.Center)
        if (action != null && onAction != null) {
            AccentButton(action, onAction, Modifier.padding(top = 16.dp))
        }
    }
}

@Composable
fun AccentButton(label: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, danger: Boolean = false) {
    val background = if (danger) Natjang.colors.danger else Natjang.colors.accent
    val ink = if (danger) Natjang.colors.dangerInk else Natjang.colors.accentInk
    Box(
        modifier
            .height(40.dp)
            .graphicsLayer { alpha = if (enabled) 1f else 0.4f }
            .clip(Natjang.shape)
            .background(background)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = NatjangType.action, color = ink)
    }
}

@Composable
fun QuietButton(label: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier
            .height(40.dp)
            .clip(Natjang.shape)
            .background(Natjang.colors.sunken)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = NatjangType.action, color = Natjang.colors.ink)
    }
}

/** 앨범 카드 아래 "이름 • 개수" 한 줄 */
@Composable
fun CountLabel(name: String, count: Int, modifier: Modifier = Modifier) {
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(fontWeight = NatjangType.captionStrong.fontWeight, color = Natjang.colors.ink)) { append(name) }
            withStyle(SpanStyle(color = Natjang.colors.muted)) { append(" • ${String.format(java.util.Locale.KOREA, "%,d", count)}") }
        },
        modifier.padding(top = 6.dp),
        style = NatjangType.caption,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}

/** 앨범 표지: 첫 항목의 정사각 썸네일. 비었으면 앨범 아이콘 */
@Composable
fun Cover(item: MediaItem?, thumbnails: ThumbnailLoader, sizePx: Int, modifier: Modifier = Modifier) {
    Box(
        modifier
            .aspectRatio(1f)
            .clip(Natjang.shape)
            .background(Natjang.colors.sunken),
        contentAlignment = Alignment.Center,
    ) {
        if (item != null) {
            MediaThumbnail(item, thumbnails, sizePx, Modifier.fillMaxSize(), background = Natjang.colors.sunken)
        } else {
            Image(
                painterResource(R.drawable.natjang_albums),
                contentDescription = null,
                modifier = Modifier.size(28.dp),
                colorFilter = ColorFilter.tint(Natjang.colors.faint),
            )
        }
    }
}

package dev.forme.gallery.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterExitState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.togetherWith
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.forme.gallery.MediaAccess
import androidx.compose.ui.res.stringResource
import dev.forme.gallery.R
import dev.forme.gallery.library.Labels
import dev.forme.gallery.library.Library
import dev.forme.gallery.library.LibraryRow
import dev.forme.gallery.library.UNKNOWN_TIME
import dev.forme.gallery.library.SortKey
import dev.forme.gallery.library.LibraryUnit
import dev.forme.gallery.library.drillDown
import dev.forme.gallery.library.libraryRows
import dev.forme.gallery.library.rowIndexOf

/** 보관함의 고르기 이름. 사진 보기에서 넘길 목록 이름이기도 하다. */
const val LIBRARY_SCOPE = "library"

/**
 * 보관함. 연, 월, 일, 전체 네 단위로 같은 사진을 다르게 묶는다(오늘의레퍼런스 "낱장"의 Library.tsx).
 * 추억 줄과 장소 이름은 첫 버전에서 뺐다(docs/scope.md#첫-버전). 단위([unit])는 사진 보기가 같은 순서로 넘기도록 위에서 갖는다.
 */
@Composable
fun LibraryTab(
    library: Library?,
    access: MediaAccess,
    canAskAccess: Boolean,
    onRequestAccess: () -> Unit,
    unit: LibraryUnit,
    onUnitChange: (LibraryUnit) -> Unit,
    rows: List<LibraryRow>,
    ui: GalleryUi,
) {
    when {
        access == MediaAccess.NONE -> Column {
            ScreenHeader(stringResource(R.string.app_name), showWordmark = true)
            if (canAskAccess) {
                EmptyState(R.drawable.natjang_library, "기기의 사진과 동영상을 날짜별로 보려면 접근을 허용해 주세요.", "허용하기", onRequestAccess)
            } else {
                EmptyState(R.drawable.natjang_library, "사진과 동영상 접근이 꺼져 있습니다. 설정의 권한에서 허용해 주세요.", "설정 열기", onRequestAccess)
            }
        }
        // 처음 읽는 동안은 머리줄만 둔다. 빈 보관함 안내가 잠깐 보였다 사라지지 않게 하기 위해서다.
        library == null -> ScreenHeader(stringResource(R.string.app_name), showWordmark = true)
        else -> LibraryContent(library, access, onRequestAccess, unit, onUnitChange, rows, ui)
    }
}

@Composable
private fun LibraryContent(
    library: Library,
    access: MediaAccess,
    onRequestAccess: () -> Unit,
    unit: LibraryUnit,
    onUnitChange: (LibraryUnit) -> Unit,
    rows: List<LibraryRow>,
    ui: GalleryUi,
) {
    // 카드를 눌러 단위를 바꿀 때 새 단위에서 처음 보여 줄 묶음
    var anchor by remember { mutableStateOf<String?>(null) }
    var previous by remember { mutableStateOf(unit) }
    var originY by remember { mutableStateOf<Float?>(null) }
    val widthPx = LocalWindowInfo.current.containerSize.width.coerceAtLeast(1)
    val selecting = ui.selection?.scope == LIBRARY_SCOPE
    // 월과 연 카드에는 고를 칸이 없으므로 일과 전체 단위에서만 고른다(Library.tsx의 canSelect).
    val canSelect = library.items.isNotEmpty() && (unit == LibraryUnit.DAY || unit == LibraryUnit.ALL)

    fun switchTo(next: LibraryUnit, groupKey: String?, center: Float? = null) {
        if (next == unit) return
        previous = unit
        originY = center
        anchor = groupKey
        onUnitChange(next)
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            ScreenHeader(
                title = stringResource(R.string.app_name),
                showWordmark = true,
                subtitle = Labels.count(library.photoCount, library.videoCount),
                trailing = { GallerySortMenu(ui.sort, ui.onSort) },
                selecting = ui.selectionHeader(LIBRARY_SCOPE),
                onSelect = if (canSelect) ({ ui.startSelection(LIBRARY_SCOPE, null) }) else null,
            )
            key(library.sort) {
                AnimatedContent(
                    targetState = unit,
                    transitionSpec = {
                        val curve = tween<Float>(NatjangMotion.THUMB_MILLIS, easing = NatjangMotion.settle)
                        val change = fadeIn(curve) togetherWith fadeOut(curve)
                        // 접을 때도 움직이는 사진이 새 대표 사진 위를 지나간다.
                        if (targetState < initialState) change.targetContentZIndex = -1f
                        change
                    },
                    label = "날짜 묶음",
                ) { shown ->
                    val visibleRows = remember(shown, library) {
                        if (shown == unit) rows else libraryRows(library, shown)
                    }
                    val spread = transition.animateFloat(
                        transitionSpec = { tween(NatjangMotion.THUMB_MILLIS, easing = NatjangMotion.settle) },
                        label = "날짜별 사진 펼치기",
                    ) { if (it == EnterExitState.Visible) 1f else 0f }
                    val arrange = shown == maxOf(previous, unit) && shown != LibraryUnit.ALL
                    DateGrid(
                        visibleRows, ui, access, onRequestAccess, anchor, widthPx, selecting,
                        if (arrange) ({ spread.value }) else null, originY, ::switchTo,
                    )
                }
            }
        }
        // 첫 화면에서는 단위 전환을 바로 보이고, 고르기를 시작하고 끝낼 때만 나가고 들어온다.
        AnimatedVisibility(
            visible = library.sort.key != SortKey.NAME && library.items.isNotEmpty() && !selecting,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 12.dp),
            enter = fadeIn(tween(NatjangMotion.QUICK_MILLIS)) + slideInVertically(tween(NatjangMotion.QUICK_MILLIS)) { it / 4 },
            exit = fadeOut(tween(NatjangMotion.QUICK_MILLIS)) + slideOutVertically(tween(NatjangMotion.QUICK_MILLIS)) { it / 4 },
        ) {
            UnitSwitcher(current = unit, onSelect = { switchTo(it, null) })
        }
    }
}

@Composable
private fun DateGrid(
    rows: List<LibraryRow>,
    ui: GalleryUi,
    access: MediaAccess,
    onRequestAccess: () -> Unit,
    anchor: String?,
    widthPx: Int,
    selecting: Boolean,
    spread: (() -> Float)?,
    originY: Float?,
    switchTo: (LibraryUnit, String, Float?) -> Unit,
) {
    val gridState = rememberLazyGridState(
        initialFirstVisibleItemIndex = if (anchor == null) 0 else LEADING_ROWS + rowIndexOf(rows, anchor),
    )
    LazyVerticalGrid(
        columns = GridCells.Fixed(3),
        state = gridState,
        modifier = Modifier.fillMaxSize(),
        // 떠 있는 단위 전환에 마지막 줄이 가리지 않게 한다(완성작의 pb-28).
        contentPadding = PaddingValues(bottom = 112.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        item(key = "lead", span = { GridItemSpan(maxLineSpan) }) {
            if (access == MediaAccess.PARTIAL) PartialAccessBar(onRequestAccess)
        }
        if (rows.isEmpty()) {
            item(key = "empty", span = { GridItemSpan(maxLineSpan) }) {
                if (access == MediaAccess.PARTIAL) {
                    EmptyState(R.drawable.natjang_library, "고른 사진과 동영상이 없습니다.")
                } else {
                    EmptyState(R.drawable.natjang_library, "사진을 찍으면 여기에 날짜별로 모입니다")
                }
            }
        }
        itemsIndexed(
            rows,
            key = { _, row -> row.key },
            span = { _, row -> if (row is LibraryRow.Tile) GridItemSpan(1) else GridItemSpan(maxLineSpan) },
            contentType = { _, row -> row::class },
        ) { index, row ->
            Box(if (spread == null) Modifier else Modifier.spreadFromGroup(gridState, index, originY, spread)) {
                when (row) {
                    is LibraryRow.Tile -> GridTile(row.item, LIBRARY_SCOPE, LIBRARY_SCOPE, ui, widthPx / 3, Modifier.aspectRatio(1f))
                    is LibraryRow.DayHero -> DayHero(row, ui, widthPx, first = index == 0, selecting = selecting)
                    is LibraryRow.Card -> GroupCard(row, ui, widthPx, first = index == 0) {
                        val (next, groupKey) = drillDown(row)
                        val card = gridState.layoutInfo.visibleItemsInfo.firstOrNull { it.key == row.key }
                        switchTo(next, groupKey, card?.let { it.offset.y + it.size.height / 2f })
                    }
                }
            }
        }
    }
}

private fun Modifier.spreadFromGroup(
    grid: LazyGridState,
    index: Int,
    originY: Float?,
    spread: () -> Float,
) = graphicsLayer {
    val amount = spread()
    if (amount >= 1f) return@graphicsLayer
    val layout = grid.layoutInfo
    val item = layout.visibleItemsInfo.firstOrNull { it.index == index + LEADING_ROWS } ?: return@graphicsLayer
    val order = (item.index - grid.firstVisibleItemIndex).coerceIn(0, 6)
    val delay = 0.045f * order
    val fold = 1f - ((amount - delay) / (1f - delay)).coerceIn(0f, 1f)
    val center = originY ?: (layout.viewportSize.height * 0.28f)
    translationX = (layout.viewportSize.width / 2f - item.offset.x - size.width / 2) * fold
    translationY = (center - item.offset.y - size.height / 2) * fold
    scaleX = 1f - 0.32f * fold
    scaleY = scaleX
    cameraDistance = 18f * density
    rotationX = -33f * fold
    rotationZ = (order % 3 - 1) * 6f * fold
}

/** 격자 맨 앞의 줄 수(부분 허용 안내 자리). 카드에서 내려갈 때 줄 번호를 맞추는 데 쓴다. */
private const val LEADING_ROWS = 1

/** 부분 허용일 때 격자 위에 두는 안내. 누르면 시스템 창에서 사진을 더 고르거나 모두 허용할 수 있다. */
@Composable
private fun PartialAccessBar(onRequestAccess: () -> Unit) {
    Row(
        Modifier
            .padding(start = 16.dp, end = 16.dp, bottom = 10.dp)
            .fillMaxWidth()
            .background(Natjang.colors.raised, Natjang.shape)
            .padding(start = 14.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("고른 사진과 동영상만 보입니다.", Modifier.weight(1f), style = NatjangType.bar, color = Natjang.colors.muted)
        Box(
            Modifier
                .heightIn(min = 44.dp)
                .clip(Natjang.shape)
                .clickable(role = Role.Button, onClick = onRequestAccess)
                .padding(horizontal = 12.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text("더 고르기", style = NatjangType.action.copy(fontSize = NatjangType.bar.fontSize), color = Natjang.colors.accent)
        }
    }
}

/**
 * 일 단위에서 하루의 첫 사진을 화면 폭으로 크게 두고 그 위에 날짜를 얹는다. 장소 줄은 장소 이름 기능을 뺐으므로 없다.
 * 고르는 중에는 칸 왼쪽 위에 동그라미가 생기므로 날짜를 그만큼 비켜 둔다(Library.tsx의 titleLeft).
 */
@Composable
private fun DayHero(row: LibraryRow.DayHero, ui: GalleryUi, sizePx: Int, first: Boolean, selecting: Boolean) {
    val titleStart by animateDpAsState(
        if (selecting) 40.dp else 16.dp,
        tween(NatjangMotion.THUMB_MILLIS, easing = NatjangMotion.settle),
        label = "hero-title",
    )
    // 하루 묶음 사이 12dp(완성작의 gap-3). 격자 간격 2dp에 10dp를 더한다.
    GridTile(
        row.item,
        LIBRARY_SCOPE,
        LIBRARY_SCOPE,
        ui,
        sizePx,
        Modifier
            .padding(top = if (first) 0.dp else 10.dp)
            .fillMaxWidth()
            .aspectRatio(4f / 3f),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(96.dp)
                .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.45f), Color.Transparent))),
        )
        Text(row.group.date?.let(ui.labels::day) ?: UNKNOWN_TIME, Modifier.padding(start = titleStart, top = 12.dp), style = NatjangType.heroTitle)
    }
}

/** 월과 연 카드: 대표 사진 한 장에 제목과 개수를 얹는다. 누르면 한 단계 아래 단위로 내려간다. */
@Composable
private fun GroupCard(row: LibraryRow.Card, ui: GalleryUi, sizePx: Int, first: Boolean, onOpen: () -> Unit) {
    val large = row.unit == LibraryUnit.YEAR
    val title = row.group.date?.let { if (large) ui.labels.year(it) else ui.labels.month(it) } ?: UNKNOWN_TIME
    Box(Modifier.padding(start = 16.dp, end = 16.dp, top = if (first) 0.dp else 10.dp)) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(if (large) 4f / 5f else 3f / 2f)
                .clip(Natjang.shape)
                .clickable(onClickLabel = "$title 열기", onClick = onOpen),
        ) {
            MediaThumbnail(row.cover, ui.thumbnails, sizePx, Modifier.fillMaxSize(), background = Natjang.colors.sunken)
            Box(
                Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            0f to Color.Black.copy(alpha = 0.5f),
                            0.5f to Color.Transparent,
                            1f to Color.Black.copy(alpha = 0.4f),
                        ),
                    ),
            )
            Text(title, Modifier.padding(start = 16.dp, top = 14.dp), style = if (large) NatjangType.cardTitleLarge else NatjangType.cardTitle)
            Text(
                Labels.count(row.group.items),
                Modifier
                    .align(Alignment.BottomStart)
                    .padding(start = 16.dp, bottom = 12.dp),
                style = NatjangType.photoCount,
            )
        }
    }
}

/** 단위 전환 칸 하나의 크기(완성작의 h-8 min-w-[52px] px-3) */
private val UnitHeight = 32.dp
private val UnitMinWidth = 52.dp

/**
 * 아래에 떠 있는 연, 월, 일, 전체 전환. 고른 칸 표시는 하나의 상자가 옆 칸까지 미끄러지고(200ms),
 * 글자색도 같은 곡선으로 바뀐다(Library.tsx의 unit-thumb).
 */
@Composable
private fun UnitSwitcher(current: LibraryUnit, onSelect: (LibraryUnit) -> Unit, modifier: Modifier = Modifier) {
    val density = LocalDensity.current
    // 처음에는 선택한 칸이 직접 배경을 그린다. 실측한 위치가 생긴 뒤부터만 이동한다.
    val slots = remember { mutableStateMapOf<LibraryUnit, Pair<Dp, Dp>>() }
    val target = slots[current]
    Box(
        modifier
            .shadow(12.dp, Natjang.shape, ambientColor = Color.Black.copy(alpha = Natjang.colors.shadowAlpha), spotColor = Color.Black.copy(alpha = Natjang.colors.shadowAlpha))
            .background(Natjang.colors.raised.copy(alpha = 0.9f), Natjang.shape)
            .padding(4.dp),
    ) {
        if (target != null) {
            val motion = tween<Dp>(NatjangMotion.THUMB_MILLIS, easing = NatjangMotion.settle)
            val thumbStart by animateDpAsState(target.first, motion, label = "unit-thumb-start")
            val thumbWidth by animateDpAsState(target.second, motion, label = "unit-thumb-width")
            Box(
                Modifier
                    .offset { IntOffset(thumbStart.roundToPx(), 0) }
                    .width(thumbWidth)
                    .height(UnitHeight)
                    .background(Natjang.colors.accent, Natjang.thumbShape),
            )
        }
        Row(Modifier.selectableGroup()) {
            LibraryUnit.entries.forEach { option ->
                val active = option == current
                val textColor by animateColorAsState(
                    if (active) Natjang.colors.accentInk else Natjang.colors.muted,
                    tween(NatjangMotion.THUMB_MILLIS, easing = NatjangMotion.settle),
                    label = "unit-text",
                )
                Box(
                    Modifier
                        .height(UnitHeight)
                        .widthIn(min = UnitMinWidth)
                        .onGloballyPositioned { coordinates ->
                            val start = with(density) { coordinates.positionInParent().x.toDp() }
                            val width = with(density) { coordinates.size.width.toDp() }
                            slots[option] = start to width
                        }
                        .clip(Natjang.thumbShape)
                        .then(if (active && target == null) Modifier.background(Natjang.colors.accent) else Modifier)
                        .selectable(selected = active, role = Role.Tab, onClick = { onSelect(option) })
                        .padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(option.label, style = NatjangType.unit, color = textColor)
                }
            }
        }
    }
}

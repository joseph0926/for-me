package dev.forme.gallery.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.forme.gallery.R
import dev.forme.gallery.library.Library
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.SearchResult

/** 검색의 고르기 이름 */
const val SEARCH_SCOPE = "search"

/** 사진 보기에서 넘길 목록: 가장 잘 맞는 순서와 날짜별 최근 순서 */
const val SEARCH_BEST_SOURCE = "search-best"
const val SEARCH_RECENT_SOURCE = "search-recent"

/** 가장 잘 맞는 사진에서 처음 보이는 칸 수. 넘으면 마지막 칸을 "+N"으로 덮는다(Search.tsx의 bestCount). */
const val SEARCH_BEST_COUNT = 6

private val SuggestionWidth = 96.dp

/**
 * 검색(Search.tsx). 날짜, 앨범 이름, 파일 이름으로 찾는다. 장소와 주제 검색은 첫 버전에서 뺐다.
 * 검색어가 없으면 앨범과 최근 달을 눌러 바로 찾게 하고, 결과는 가장 잘 맞는 여섯 칸과 날짜별 최근 순으로 보인다.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SearchTab(
    queryState: TextFieldState,
    expanded: Boolean,
    onExpand: () -> Unit,
    library: Library?,
    result: SearchResult?,
    collections: List<MediaCollection>,
    ui: GalleryUi,
) {
    val trimmed = queryState.text.trim()
    val widthPx = LocalWindowInfo.current.containerSize.width.coerceAtLeast(1)
    val suggestionPx = with(LocalDensity.current) { SuggestionWidth.roundToPx() }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("검색", selecting = ui.selectionHeader(SEARCH_SCOPE))
        SearchField(queryState)
        LazyVerticalGrid(
            columns = GridCells.Fixed(3),
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            if (trimmed.isEmpty() || library == null) {
                suggestions(library, collections, suggestionPx, queryState::setTextAndPlaceCursorAtEnd, ui)
                return@LazyVerticalGrid
            }
            if (result == null || result.count == 0) {
                item(key = "none", span = { GridItemSpan(maxLineSpan) }) {
                    Text(
                        "'$trimmed'에 맞는 사진이 없습니다",
                        Modifier.padding(start = 24.dp, end = 24.dp, top = 64.dp),
                        style = NatjangType.body,
                        color = Natjang.colors.muted,
                        textAlign = TextAlign.Center,
                    )
                }
                return@LazyVerticalGrid
            }
            item(key = "best-title", span = { GridItemSpan(maxLineSpan) }) {
                Row(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 10.dp), verticalAlignment = Alignment.Bottom) {
                    Text("가장 잘 맞는 사진", style = NatjangType.sectionTitle, color = Natjang.colors.ink)
                    Text(" ${result.count}", style = NatjangType.captionStrong, color = Natjang.colors.muted)
                }
            }
            val rest = result.count - SEARCH_BEST_COUNT
            val shown = if (expanded) result.best else result.best.take(SEARCH_BEST_COUNT)
            itemsIndexed(shown, key = { _, item -> "best-${item.id}" }) { index, item ->
                val covered = !expanded && rest > 0 && index == SEARCH_BEST_COUNT - 1
                if (covered) {
                    MoreTile(item, rest, widthPx / 3, ui, onExpand)
                } else {
                    GridTile(item, SEARCH_SCOPE, SEARCH_BEST_SOURCE, ui, widthPx / 3, Modifier.aspectRatio(1f))
                }
            }
            item(key = "recent-title", span = { GridItemSpan(maxLineSpan) }) {
                Text("최근 순", Modifier.padding(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 4.dp), style = NatjangType.sectionTitle, color = Natjang.colors.ink)
            }
            result.recentByDay.forEach { group ->
                item(key = "day-${group.key}", span = { GridItemSpan(maxLineSpan) }) {
                    Text(
                        group.date?.let(ui.labels::day) ?: dev.forme.gallery.library.UNKNOWN_TIME,
                        Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp),
                        style = NatjangType.captionStrong,
                        color = Natjang.colors.muted,
                    )
                }
                itemsIndexed(group.items, key = { _, item -> "recent-${item.id}" }) { _, item ->
                    GridTile(item, SEARCH_SCOPE, SEARCH_RECENT_SOURCE, ui, widthPx / 3, Modifier.aspectRatio(1f))
                }
            }
        }
    }
}

@Composable
private fun SearchField(queryState: TextFieldState) {
    Row(
        Modifier
            .padding(start = 16.dp, end = 16.dp, bottom = 12.dp)
            .fillMaxWidth()
            .height(40.dp)
            .clip(Natjang.shape)
            .background(Natjang.colors.sunken)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(painterResource(R.drawable.natjang_search), contentDescription = null, modifier = Modifier.size(18.dp), colorFilter = ColorFilter.tint(Natjang.colors.muted))
        Box(
            Modifier
                .weight(1f)
                .padding(start = 8.dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            if (queryState.text.isEmpty()) Text("날짜, 앨범, 파일 이름", style = NatjangType.body, color = Natjang.colors.faint)
            BasicTextField(
                state = queryState,
                lineLimits = TextFieldLineLimits.SingleLine,
                textStyle = NatjangType.body.copy(color = Natjang.colors.ink),
                cursorBrush = SolidColor(Natjang.colors.accent),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { contentDescription = "검색어" },
            )
        }
        if (queryState.text.isNotEmpty()) {
            Box(
                Modifier
                    .size(24.dp)
                    .clickable(onClickLabel = "검색어 지우기", role = Role.Button) { queryState.clearText() },
                contentAlignment = Alignment.Center,
            ) {
                Image(
                    painterResource(R.drawable.natjang_close),
                    contentDescription = "검색어 지우기",
                    modifier = Modifier.size(16.dp),
                    colorFilter = ColorFilter.tint(Natjang.colors.muted),
                )
            }
        }
    }
}

/** 검색어가 없을 때: 앨범 표지를 누르면 그 이름으로, 달을 누르면 그 달로 찾는다. */
@OptIn(ExperimentalLayoutApi::class)
private fun LazyGridScope.suggestions(
    library: Library?,
    collections: List<MediaCollection>,
    suggestionPx: Int,
    onQueryChange: (String) -> Unit,
    ui: GalleryUi,
) {
    val withItems = collections.filter { it.items.isNotEmpty() }
    if (withItems.isNotEmpty()) {
        item(key = "albums", span = { GridItemSpan(maxLineSpan) }) {
            Column {
                Text("앨범", Modifier.padding(horizontal = 16.dp), style = NatjangType.sectionTitle, color = Natjang.colors.ink)
                LazyRow(
                    Modifier.padding(top = 10.dp),
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(withItems, key = { it.route }) { collection ->
                        Column(
                            Modifier
                                .width(SuggestionWidth)
                                .clickable(onClickLabel = "${collection.name}로 찾기") { onQueryChange(collection.name) },
                        ) {
                            Cover(collection.items.firstOrNull(), ui.thumbnails, suggestionPx)
                            Text(collection.name, Modifier.padding(top = 6.dp), style = NatjangType.captionStrong, color = Natjang.colors.ink, maxLines = 1)
                        }
                    }
                }
            }
        }
    }
    val months = library?.captureMonths.orEmpty()
    if (months.isNotEmpty()) {
        item(key = "months", span = { GridItemSpan(maxLineSpan) }) {
            Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 24.dp)) {
                Text("날짜", style = NatjangType.sectionTitle, color = Natjang.colors.ink)
                FlowRow(
                    Modifier.padding(top = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    months.forEach { date ->
                        Box(
                            Modifier
                                .height(36.dp)
                                .clip(Natjang.shape)
                                .background(Natjang.colors.sunken)
                                // 해가 없는 "11월"은 모든 해에서 찾으므로 연도를 붙여 그 달만 찾는다.
                                .clickable(role = Role.Button) { onQueryChange("${date.year}년 ${date.monthValue}월") }
                                .padding(horizontal = 14.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(ui.labels.month(date), style = NatjangType.unit, color = Natjang.colors.ink)
                        }
                    }
                }
            }
        }
    }
}

/** 가장 잘 맞는 사진의 마지막 칸: 나머지 장수를 덮어 보이고 누르면 모두 펼친다. */
@Composable
private fun MoreTile(item: MediaItem, rest: Int, sizePx: Int, ui: GalleryUi, onExpand: () -> Unit) {
    Box(
        Modifier
            .aspectRatio(1f)
            .clickable(onClickLabel = "나머지 ${rest}장 더 보기", onClick = onExpand),
        contentAlignment = Alignment.Center,
    ) {
        MediaThumbnail(item, ui.thumbnails, sizePx, Modifier.fillMaxSize(), background = Natjang.colors.sunken)
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.45f)),
        )
        Text("+$rest", style = NatjangType.plusCount)
    }
}

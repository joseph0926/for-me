package dev.forme.gallery.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import dev.forme.gallery.library.SortKey
import dev.forme.gallery.library.UNKNOWN_TIME
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.forme.gallery.R
import dev.forme.gallery.library.Labels
import dev.forme.gallery.library.MediaItem

/** 앨범 화면에서 여는 모음의 종류 */
enum class CollectionKind { DEVICE, FAVORITES, USER, TRASH }

/**
 * 앨범 화면에서 여는 모음 하나(collections.ts). 기기 폴더, 즐겨찾기, 앱에서 만든 앨범, 최근 삭제됨을 같은 모양으로 다룬다.
 * [route]는 "device:번호", "favorites", "album:번호", "trash"이고, 고르기 이름과 사진 보기의 목록 이름으로도 쓴다.
 */
data class MediaCollection(val route: String, val name: String, val items: List<MediaItem>, val kind: CollectionKind) {
    val scope: String get() = "collection:$route"
}

/** 기기 폴더 표지의 폭(Albums.tsx의 w-[96px]) */
private val FolderWidth = 96.dp

/**
 * 앨범(Albums.tsx). 기기 폴더의 정사각 가로 줄, 2열 앨범 카드(맨 앞은 즐겨찾기), 맨 아래 최근 삭제됨.
 * [route]가 있으면 그 모음의 격자를 보인다. 뒤로를 누르면 앨범 목록으로 돌아간다.
 */
@Composable
fun AlbumsTab(
    route: String?,
    folders: List<MediaCollection>,
    albums: List<MediaCollection>,
    trash: MediaCollection,
    open: (String) -> MediaCollection?,
    onRoute: (String?) -> Unit,
    onNewAlbum: () -> Unit,
    onPickFromLibrary: () -> Unit,
    ui: GalleryUi,
) {
    val collection = route?.let(open)
    BackHandler(enabled = collection != null && ui.selection == null) { onRoute(null) }
    if (collection != null) {
        AlbumDetail(collection, onBack = { onRoute(null) }, onPickFromLibrary = onPickFromLibrary, ui = ui)
        return
    }
    val folderPx = with(LocalDensity.current) { FolderWidth.roundToPx() }
    val cardPx = LocalWindowInfo.current.containerSize.width / 2
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 32.dp)) {
        item(key = "header") {
            ScreenHeader(
                title = "앨범",
                trailing = {
                    Box(
                        Modifier
                            .size(32.dp)
                            .clip(Natjang.shape)
                            .background(Natjang.colors.sunken)
                            .clickable(onClickLabel = "새 앨범", role = Role.Button, onClick = onNewAlbum),
                        contentAlignment = Alignment.Center,
                    ) {
                        Image(painterResource(R.drawable.natjang_plus), contentDescription = "새 앨범", modifier = Modifier.size(20.dp), colorFilter = ColorFilter.tint(Natjang.colors.ink))
                    }
                },
            )
        }
        if (folders.isNotEmpty()) {
            item(key = "devices") {
                Column(Modifier.padding(top = 8.dp)) {
                    Text("기기", Modifier.padding(horizontal = 16.dp), style = NatjangType.sectionTitle, color = Natjang.colors.ink)
                    LazyRow(
                        Modifier.padding(top = 10.dp),
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(folders, key = { it.route }) { folder ->
                            Column(
                                Modifier
                                    .width(FolderWidth)
                                    .clickable(onClickLabel = "${folder.name} 열기") { onRoute(folder.route) },
                            ) {
                                Cover(folder.items.firstOrNull(), ui.thumbnails, folderPx)
                                CountLabel(folder.name, folder.items.size)
                            }
                        }
                    }
                }
            }
        }
        item(key = "mine-title") {
            Text(
                "내 앨범",
                Modifier.padding(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 10.dp),
                style = NatjangType.sectionTitle,
                color = Natjang.colors.ink,
            )
        }
        // 2열 카드. 열 사이 12dp, 줄 사이 16dp(Albums.tsx의 gap-x-3 gap-y-4).
        items(albums.chunked(2), key = { row -> row.first().route }) { row ->
            Row(
                Modifier
                    .padding(start = 16.dp, end = 16.dp, bottom = 16.dp)
                    .fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                row.forEach { album ->
                    Column(
                        Modifier
                            .weight(1f)
                            .clickable(onClickLabel = "${album.name} 열기") { onRoute(album.route) },
                    ) {
                        Cover(album.items.firstOrNull(), ui.thumbnails, cardPx)
                        CountLabel(album.name, album.items.size)
                    }
                }
                if (row.size == 1) Box(Modifier.weight(1f))
            }
        }
        item(key = "trash") {
            Row(
                Modifier
                    .padding(start = 16.dp, end = 16.dp, top = 8.dp)
                    .fillMaxWidth()
                    .height(48.dp)
                    .clickable(onClickLabel = "최근 삭제됨 열기") { onRoute(trash.route) },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Image(painterResource(R.drawable.natjang_trash), contentDescription = null, modifier = Modifier.size(20.dp), colorFilter = ColorFilter.tint(Natjang.colors.muted))
                Text(trash.name, Modifier.weight(1f).padding(start = 12.dp), style = NatjangType.rowTitle, color = Natjang.colors.ink)
                Text("${trash.items.size}", style = NatjangType.caption, color = Natjang.colors.muted)
                Image(
                    painterResource(R.drawable.natjang_chevron),
                    contentDescription = null,
                    modifier = Modifier
                        .padding(start = 8.dp)
                        .size(18.dp),
                    colorFilter = ColorFilter.tint(Natjang.colors.faint),
                )
            }
        }
    }
}

/**
 * 모음 하나의 격자(AlbumDetail.tsx). 최근 삭제됨도 같은 화면에서 열고, 고르면 복구와 영구 삭제를 한다.
 * 빈 앱 앨범은 보관함에서 사진을 골라 채우도록 안내한다.
 */
@Composable
private fun AlbumDetail(collection: MediaCollection, onBack: () -> Unit, onPickFromLibrary: () -> Unit, ui: GalleryUi) {
    val widthPx = LocalWindowInfo.current.containerSize.width.coerceAtLeast(1)
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(
            title = collection.name,
            trailing = { if (collection.kind != CollectionKind.TRASH) GallerySortMenu(ui.sort, ui.onSort) },
            subtitle = Labels.count(collection.items),
            selecting = ui.selectionHeader(collection.scope),
            onSelect = if (collection.items.isNotEmpty()) ({ ui.startSelection(collection.scope, null) }) else null,
            onBack = onBack,
        )
        if (collection.items.isEmpty()) {
            when (collection.kind) {
                CollectionKind.USER -> EmptyState(R.drawable.natjang_album_add, "보관함에서 사진을 골라 이 앨범을 채우세요", "사진 고르기", onPickFromLibrary)
                CollectionKind.TRASH -> EmptyState(R.drawable.natjang_trash, "최근 삭제한 항목이 없습니다")
                else -> EmptyState(R.drawable.natjang_albums, "항목이 없습니다")
            }
            return@Column
        }
        val groups = remember(collection, ui.sort, ui.zone) {
            if (collection.kind == CollectionKind.TRASH || ui.sort.key == SortKey.NAME) {
                mapOf(null to collection.items)
            } else collection.items.groupBy { ui.sort.date(it, ui.zone)?.let(ui.labels::day) ?: UNKNOWN_TIME }
        }
        LazyVerticalGrid(
            columns = GridCells.Fixed(3),
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            if (collection.kind == CollectionKind.TRASH) {
                item(key = "trash-note", span = { GridItemSpan(maxLineSpan) }) {
                    Text(
                        "휴지통 항목은 기기가 정한 기간(보통 30일)이 지나면 영구 삭제됩니다.",
                        Modifier.padding(start = 16.dp, end = 16.dp, bottom = 10.dp),
                        style = NatjangType.small,
                        color = Natjang.colors.muted,
                    )
                }
            }
            groups.forEach { (label, group) ->
                if (label != null) item(key = "day-$label", span = { GridItemSpan(maxLineSpan) }) {
                    Text(label, Modifier.padding(12.dp), style = NatjangType.captionStrong)
                }
                items(group, key = { it.id }) { item ->
                    GridTile(item, collection.scope, collection.scope, ui, widthPx / 3, Modifier.aspectRatio(1f))
                }
            }
        }
    }
}

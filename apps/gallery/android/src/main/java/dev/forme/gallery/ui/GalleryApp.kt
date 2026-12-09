package dev.forme.gallery.ui

import androidx.activity.compose.BackHandler
import androidx.annotation.DrawableRes
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsIgnoringVisibility
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.forme.gallery.CreateAlbumResult
import dev.forme.gallery.GalleryViewModel
import dev.forme.gallery.LibraryState
import dev.forme.gallery.MediaAccess
import dev.forme.gallery.R
import dev.forme.gallery.library.Labels
import dev.forme.gallery.library.GallerySort
import dev.forme.gallery.library.SortKey
import dev.forme.gallery.library.LibraryUnit
import dev.forme.gallery.library.MAX_ITEMS_PER_REQUEST
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.deviceFolders
import dev.forme.gallery.library.libraryRows
import dev.forme.gallery.library.search
import dev.forme.gallery.library.viewerOrder
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

/** 칸이 화면 위아래 끝에서 이만큼 안쪽에 걸쳐 있어야 그 칸에서 사진 보기가 열리고 그 칸으로 닫힌다(화면 레퍼런스 Viewer.tsx의 40px). */
private val TileVisibleMargin = 40.dp

/** 아래 탭(App.tsx). 추억과 장소 탭은 첫 버전에서 뺐다. */
enum class Tab(val label: String, @param:DrawableRes val icon: Int) {
    LIBRARY("보관함", R.drawable.natjang_library),
    ALBUMS("앨범", R.drawable.natjang_albums),
    SEARCH("검색", R.drawable.natjang_search),
}

/** 고르는 중인 화면([scope])과 고른 순서대로의 항목 번호 */
data class Selection(val scope: String, val ids: List<Long>)

/** 사진 보기에서 넘기는 목록([source])과 보고 있는 항목 */
data class ViewerRequest(val source: String, val shownId: Long)

private val SelectionSaver = Saver<Selection?, Any>(
    save = { selection -> selection?.let { arrayListOf(it.scope, it.ids.toLongArray()) } },
    restore = { saved -> (saved as List<*>).let { Selection(it[0] as String, (it[1] as LongArray).toList()) } },
)

private val ViewerSaver = Saver<ViewerRequest?, Any>(
    save = { request -> request?.let { arrayListOf(it.source, it.shownId) } },
    restore = { saved -> (saved as List<*>).let { ViewerRequest(it[0] as String, it[1] as Long) } },
)

/** 결과를 기다리는 요청에 딸린 일: 알림 문구, 끝나면 고르기를 닫을지, 5초 실행 취소를 둘지 */
private data class PendingChange(val message: String?, val endsSelection: Boolean, val undoable: Boolean)

/** 실행 취소는 휴지통과 되돌리기만 있다. 즐겨찾기는 다시 누르면 되고, 영구 삭제는 되돌릴 수 없다. */
private fun MediaChange.undo(): MediaChange? = when (this) {
    is MediaChange.Trash -> MediaChange.Restore(items)
    is MediaChange.Restore -> MediaChange.Trash(items)
    is MediaChange.Favorite, is MediaChange.Purge -> null
}

/**
 * 여러 화면이 함께 쓰는 칸 동작과 표기. 고르기와 사진 보기 열기는 화면마다 따로 두지 않고 앱이 한 곳에서 맡는다
 * (App.tsx의 UiContext).
 */
@Stable
class GalleryUi(
    val thumbnails: ThumbnailLoader,
    val tileBounds: TileBounds,
    val labels: Labels,
    val zone: ZoneId,
    val sort: GallerySort,
    val onSort: (GallerySort) -> Unit,
    val selection: Selection?,
    /** [selection] 가운데 지금도 있는 항목 수. 고르는 사이 다른 앱이 지운 항목은 세지 않는다. */
    private val selectedCount: Int,
    val startSelection: (scope: String, firstId: Long?) -> Unit,
    val toggleSelected: (Long) -> Unit,
    val endSelection: () -> Unit,
    val openViewer: (source: String, id: Long) -> Unit,
) {
    fun selectionHeader(scope: String): SelectionHeaderState? =
        selection?.takeIf { it.scope == scope }?.let { SelectionHeaderState(selectedCount, endSelection) }

    fun tileSelection(scope: String, id: Long): TileSelection = when {
        selection?.scope != scope -> TileSelection.OFF
        id in selection.ids -> TileSelection.SELECTED
        else -> TileSelection.UNSELECTED
    }
}

/** 격자 칸 하나. 누르면 [source] 목록으로 사진 보기를 열고, 고르는 중이면 고르거나 풀고, 길게 누르면 고르기를 시작한다. */
@Composable
fun GridTile(
    item: MediaItem,
    scope: String,
    source: String,
    ui: GalleryUi,
    sizePx: Int,
    modifier: Modifier = Modifier,
    overlay: @Composable BoxScope.() -> Unit = {},
) {
    val selecting = ui.selection?.scope == scope
    SelectableTile(
        item = item,
        selection = ui.tileSelection(scope, item.id),
        tileBounds = ui.tileBounds,
        label = accessibleLabel(item, ui.labels, ui.zone),
        onTap = { if (selecting) ui.toggleSelected(item.id) else ui.openViewer(source, item.id) },
        onLongPress = { if (selecting) ui.toggleSelected(item.id) else ui.startSelection(scope, item.id) },
        modifier = modifier,
    ) {
        MediaThumbnail(item, ui.thumbnails, sizePx, Modifier.fillMaxSize(), background = Natjang.colors.sunken)
        overlay()
        VideoBadge(item)
    }
}

/**
 * 갤러리 앱의 틀(App.tsx). 아래 탭(보관함, 앨범, 검색), 고르는 중의 동작 막대, 사진 보기, 시트와 알림 띠를 맡는다.
 * 사진 정보를 바꾸는 요청은 [skipsConfirm](미디어 관리 허용과 전체 허용)일 때만 확인 창 없이 끝나고 5초 실행 취소를 둔다.
 * [showManageMediaGuide]면 처음 휴지통 요청 때 미디어 관리 허용을 한 번 안내한다.
 */
@Composable
fun GalleryApp(
    viewModel: GalleryViewModel,
    access: MediaAccess,
    canAskAccess: Boolean,
    onRequestAccess: () -> Unit,
    skipsConfirm: Boolean,
    showManageMediaGuide: Boolean,
    onManageMediaGuideSeen: () -> Unit,
    onOpenManageMediaSettings: () -> Unit,
) = NatjangTheme {
    val state by viewModel.library.collectAsStateWithLifecycle()
    val loaded = state as? LibraryState.Loaded
    val library = loaded?.library
    val trashed = loaded?.trashed.orEmpty()
    val appAlbums = loaded?.albums.orEmpty()
    val labels = remember(library) { Labels(LocalDate.now()) }
    val zone = remember(library) { ZoneId.systemDefault() }
    val tileBounds = remember { TileBounds() }
    val coroutines = rememberCoroutineScope()
    val windowHeight = LocalWindowInfo.current.containerSize.height.toFloat()
    val marginPx = with(LocalDensity.current) { TileVisibleMargin.toPx() }

    var tab by rememberSaveable { mutableStateOf(Tab.LIBRARY) }
    var dateUnit by rememberSaveable { mutableStateOf(LibraryUnit.DAY) }
    val unit = if (library?.sort?.key == SortKey.NAME) LibraryUnit.ALL else dateUnit
    var albumRoute by rememberSaveable { mutableStateOf<String?>(null) }
    val queryState = rememberTextFieldState()
    val query = queryState.text.toString()
    var expandedFor by rememberSaveable { mutableStateOf<String?>(null) }
    var selection by rememberSaveable(stateSaver = SelectionSaver) { mutableStateOf<Selection?>(null) }
    var viewer by rememberSaveable(stateSaver = ViewerSaver) { mutableStateOf<ViewerRequest?>(null) }
    var sheet by remember { mutableStateOf<SheetRequest?>(null) }
    var toast by remember { mutableStateOf<ToastMessage?>(null) }
    var pending by remember { mutableStateOf<PendingChange?>(null) }

    // 모음: 기기 폴더, 즐겨찾기, 앱 앨범, 최근 삭제됨
    val folders = remember(library) {
        library?.let { deviceFolders(it.items) }.orEmpty().map { MediaCollection("device:${it.id}", it.name, it.items, CollectionKind.DEVICE) }
    }
    val favorites = remember(library) { MediaCollection("favorites", "즐겨찾기", library?.items.orEmpty().filter { it.favorite }, CollectionKind.FAVORITES) }
    val userAlbums = remember(appAlbums) { appAlbums.map { MediaCollection("album:${it.id}", it.name, it.items, CollectionKind.USER) } }
    val trash = remember(trashed) { MediaCollection("trash", "최근 삭제됨", trashed, CollectionKind.TRASH) }
    val collections = remember(folders, favorites, userAlbums, trash) { folders + favorites + userAlbums + trash }
    fun collection(route: String) = collections.firstOrNull { it.route == route }

    // 검색에서 항목마다 속한 모음 이름(기기 폴더, 즐겨찾기, 앱 앨범)
    val collectionNames = remember(folders, favorites, userAlbums) {
        val names = HashMap<Long, MutableList<String>>()
        (folders + favorites + userAlbums).forEach { c -> c.items.forEach { names.getOrPut(it.id) { mutableListOf() } += c.name } }
        names as Map<Long, List<String>>
    }
    val rows = remember(library, unit) { library?.let { libraryRows(it, unit) }.orEmpty() }
    val searchResult = remember(query, library, collectionNames) { library?.let { search(query, it, collectionNames) } }

    fun viewerItems(source: String): List<MediaItem> = when {
        source == LIBRARY_SCOPE -> viewerOrder(rows)
        source == SEARCH_BEST_SOURCE -> searchResult?.best.orEmpty()
        source == SEARCH_RECENT_SOURCE -> searchResult?.recentByDay.orEmpty().flatMap { it.items }
        source.startsWith("collection:") -> collection(source.removePrefix("collection:"))?.items.orEmpty()
        else -> emptyList()
    }

    // 고른 항목. 고르는 사이 다른 앱이 지운 항목은 빠진다.
    val selectedItems = selection?.let { s ->
        val pool = (if (s.scope.startsWith("collection:")) viewerItems(s.scope) else library?.items.orEmpty()).associateBy { it.id }
        s.ids.mapNotNull { pool[it] }
    }.orEmpty()

    val changer = rememberMediaChanger { change, outcome ->
        val after = pending
        pending = null
        when (outcome) {
            ChangeOutcome.DONE -> {
                viewModel.refresh(access)
                if (after?.endsSelection == true) selection = null
                after?.message?.let { toast = ToastMessage(it, if (after.undoable) change.undo() else null) }
            }
            ChangeOutcome.CANCELED -> Unit
            ChangeOutcome.FAILED -> {
                viewModel.refresh(access)
                toast = ToastMessage("바꾸지 못했습니다. 이미 옮겨졌거나 지워졌을 수 있습니다.")
            }
            ChangeOutcome.TOO_MANY -> toast = ToastMessage("한 번에 ${String.format(Locale.KOREA, "%,d", MAX_ITEMS_PER_REQUEST)}개까지 할 수 있습니다")
        }
    }

    fun runNow(change: MediaChange, message: String?, endsSelection: Boolean) {
        if (changer.busy) return
        pending = PendingChange(message, endsSelection, undoable = skipsConfirm && change.undo() != null)
        changer.run(change)
    }

    // 확인 창이 뜨는 요청(즐겨찾기 밖)은 처음 한 번 미디어 관리 허용을 안내한다.
    fun startChange(change: MediaChange, message: String?, endsSelection: Boolean) {
        if (change !is MediaChange.Favorite && showManageMediaGuide) {
            sheet = SheetRequest.ManageMedia(change, message, endsSelection)
            return
        }
        runNow(change, message, endsSelection)
    }

    val ui = GalleryUi(
        thumbnails = viewModel.thumbnails,
        tileBounds = tileBounds,
        labels = labels,
        zone = zone,
        sort = library?.sort ?: GallerySort(),
        onSort = viewModel::chooseSort,
        selection = selection,
        selectedCount = selectedItems.size,
        startSelection = { scope, first -> selection = Selection(scope, listOfNotNull(first)) },
        toggleSelected = { id ->
            selection = selection?.let { s -> s.copy(ids = if (id in s.ids) s.ids - id else s.ids + id) }
        },
        endSelection = { selection = null },
        openViewer = { source, id -> viewer = ViewerRequest(source, id) },
    )

    fun chooseTab(next: Tab) {
        selection = null
        // 지금 탭을 다시 누르면 그 탭의 첫 화면으로 돌아간다.
        if (next == tab && next == Tab.ALBUMS) albumRoute = null
        tab = next
    }

    BackHandler(enabled = selection != null) { selection = null }

    val tabStates = rememberSaveableStateHolder()
    // 시트가 열리면 뒤 화면이 0.97배로 줄며 물러난다(App.tsx).
    val backScale by animateFloatAsState(
        if (sheet != null) 0.97f else 1f,
        tween(NatjangMotion.SHEET_MILLIS, easing = NatjangMotion.settle),
        label = "sheet-back",
    )
    Box(
        Modifier
            .fillMaxSize()
            .background(Natjang.colors.surface),
    ) {
        Column(
            Modifier
                .fillMaxSize()
                .graphicsLayer {
                    scaleX = backScale
                    scaleY = backScale
                },
        ) {
            Box(Modifier.weight(1f)) {
                tabStates.SaveableStateProvider(tab.name) {
                    when (tab) {
                        Tab.LIBRARY -> LibraryTab(library, access, canAskAccess, onRequestAccess, unit, { dateUnit = it }, rows, ui)
                        Tab.ALBUMS -> AlbumsTab(
                            route = albumRoute,
                            folders = folders,
                            albums = listOf(favorites) + userAlbums,
                            trash = trash,
                            open = ::collection,
                            onRoute = { albumRoute = it },
                            onNewAlbum = { sheet = SheetRequest.NewAlbum(emptyList()) },
                            onPickFromLibrary = {
                                tab = Tab.LIBRARY
                                if (unit == LibraryUnit.YEAR || unit == LibraryUnit.MONTH) dateUnit = LibraryUnit.DAY
                                selection = Selection(LIBRARY_SCOPE, emptyList())
                            },
                            ui = ui,
                        )
                        Tab.SEARCH -> SearchTab(
                            queryState = queryState,
                            expanded = expandedFor == query.trim(),
                            onExpand = { expandedFor = query.trim() },
                            library = library,
                            result = searchResult,
                            collections = folders + favorites + userAlbums,
                            ui = ui,
                        )
                    }
                }
            }
            val current = selection
            if (current != null) {
                SelectionBar(
                    trashScope = current.scope == trash.scope,
                    count = selectedItems.size,
                    allFavorite = selectedItems.isNotEmpty() && selectedItems.all { it.favorite },
                    onFavorite = { on ->
                        val n = selectedItems.size
                        startChange(MediaChange.Favorite(selectedItems, on), if (on) "${n}장을 즐겨찾기했습니다" else "${n}장을 즐겨찾기에서 뺐습니다", true)
                    },
                    onAddToAlbum = { sheet = SheetRequest.AddToAlbum(selectedItems) },
                    onTrash = { startChange(MediaChange.Trash(selectedItems), "${selectedItems.size}장을 휴지통으로 옮겼습니다", true) },
                    onRestore = { startChange(MediaChange.Restore(selectedItems), "${selectedItems.size}장을 복구했습니다", true) },
                    onPurge = { sheet = SheetRequest.Purge(selectedItems) },
                )
            } else {
                TabBar(tab, ::chooseTab)
            }
        }

        viewer?.takeIf { loaded != null }?.let { request ->
            Viewer(
                items = viewerItems(request.source),
                shownId = request.shownId,
                onShownChange = { id -> viewer = viewer?.copy(shownId = id) },
                onClose = { viewer = null },
                labels = labels,
                zone = zone,
                thumbnails = viewModel.thumbnails,
                tileBounds = { id -> tileBounds.visible(id, windowHeight, marginPx) },
                trash = request.source == trash.scope,
                actions = ViewerActions(
                    onFavorite = { item, on -> startChange(MediaChange.Favorite(listOf(item), on), null, false) },
                    onTrash = { item -> startChange(MediaChange.Trash(listOf(item)), "휴지통으로 옮겼습니다", false) },
                    onRestore = { item -> startChange(MediaChange.Restore(listOf(item)), "보관함으로 복구했습니다", false) },
                    onPurge = { item -> sheet = SheetRequest.Purge(listOf(item)) },
                ),
            )
        }

        SheetLayer(sheet, onDismiss = { sheet = null }) { request ->
            when (request) {
                is SheetRequest.AddToAlbum -> AddToAlbumSheet(
                    items = request.items,
                    albums = appAlbums,
                    thumbnails = viewModel.thumbnails,
                    onNewAlbum = { sheet = SheetRequest.NewAlbum(request.items) },
                    onPick = { album ->
                        coroutines.launch {
                            val added = viewModel.addToAlbum(album.id, request.items)
                            val skipped = request.items.size - added
                            sheet = null
                            selection = null
                            toast = ToastMessage(
                                if (skipped > 0) "'${album.name}' 앨범에 ${added}장 추가했습니다. 이미 있던 ${skipped}장은 건너뛰었습니다" else "'${album.name}' 앨범에 ${added}장 추가했습니다",
                            )
                        }
                    },
                )
                is SheetRequest.NewAlbum -> NewAlbumSheet(
                    takenNames = appAlbums.map { it.name }.toSet(),
                    onCancel = { sheet = null },
                    onCreate = { name ->
                        coroutines.launch {
                            when (val result = viewModel.createAlbum(name, request.items)) {
                                is CreateAlbumResult.Created -> {
                                    sheet = null
                                    selection = null
                                    toast = ToastMessage(
                                        if (request.items.isNotEmpty()) "'$name' 앨범을 만들고 ${request.items.size}장 넣었습니다" else "'$name' 앨범을 만들었습니다",
                                    )
                                    tab = Tab.ALBUMS
                                    albumRoute = "album:${result.albumId}"
                                }
                                CreateAlbumResult.NameTaken -> toast = ToastMessage("같은 이름의 앨범이 있습니다")
                            }
                        }
                    },
                )
                is SheetRequest.Purge -> PurgeSheet(
                    count = request.items.size,
                    onCancel = { sheet = null },
                    onConfirm = {
                        sheet = null
                        startChange(MediaChange.Purge(request.items), "${request.items.size}개 항목을 영구 삭제했습니다", true)
                    },
                )
                is SheetRequest.ManageMedia -> ManageMediaSheet(
                    onContinue = {
                        sheet = null
                        onManageMediaGuideSeen()
                        runNow(request.change, request.message, request.endsSelection)
                    },
                    onOpenSettings = {
                        sheet = null
                        onManageMediaGuideSeen()
                        onOpenManageMediaSettings()
                    },
                )
            }
        }

        ToastLayer(
            toast,
            onUndo = { change ->
                toast = null
                runNow(change, null, false)
            },
            onTimeout = { toast = null },
        )
    }
}

/** 아래 탭 막대(App.tsx). 고른 탭은 굵은 글자와 강조색 아이콘이다. */
@Composable
private fun TabBar(current: Tab, onSelect: (Tab) -> Unit) {
    BarRow(Modifier.selectableGroup()) {
        Tab.entries.forEach { entry ->
            val active = entry == current
            BarItem(
                icon = entry.icon,
                label = entry.label,
                iconTint = if (active) Natjang.colors.accent else Natjang.colors.muted,
                labelColor = if (active) Natjang.colors.ink else Natjang.colors.muted,
                bold = active,
                modifier = Modifier
                    .width(80.dp)
                    .selectable(selected = active, role = Role.Tab, onClick = { onSelect(entry) }),
            )
        }
    }
}

/** 고르는 중의 동작 막대(App.tsx). 최근 삭제됨에서는 복구와 영구 삭제다. 고른 항목이 없으면 흐리게 두고 누를 수 없다. */
@Composable
private fun SelectionBar(
    trashScope: Boolean,
    count: Int,
    allFavorite: Boolean,
    onFavorite: (Boolean) -> Unit,
    onAddToAlbum: () -> Unit,
    onTrash: () -> Unit,
    onRestore: () -> Unit,
    onPurge: () -> Unit,
) {
    val enabled = count > 0
    BarRow {
        if (trashScope) {
            ActionItem(R.drawable.natjang_restore, "복구", enabled, onRestore)
            ActionItem(R.drawable.natjang_trash, "영구 삭제", enabled, onPurge)
        } else {
            ActionItem(
                if (allFavorite) R.drawable.natjang_heart_filled else R.drawable.natjang_heart,
                if (allFavorite) "즐겨찾기 해제" else "즐겨찾기",
                enabled,
            ) { onFavorite(!allFavorite) }
            ActionItem(R.drawable.natjang_album_add, "앨범에 추가", enabled, onAddToAlbum)
            ActionItem(R.drawable.natjang_trash, "휴지통", enabled, onTrash)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BarRow(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Row(
        modifier
            .fillMaxWidth()
            .background(Natjang.colors.raised)
            .windowInsetsPadding(WindowInsets.navigationBarsIgnoringVisibility)
            .height(56.dp),
        horizontalArrangement = Arrangement.SpaceAround,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        content()
    }
}

@Composable
private fun ActionItem(@DrawableRes icon: Int, label: String, enabled: Boolean, onClick: () -> Unit) {
    val color = if (enabled) Natjang.colors.ink else Natjang.colors.faint
    BarItem(
        icon = icon,
        label = label,
        iconTint = color,
        labelColor = color,
        bold = true,
        modifier = Modifier
            .width(96.dp)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick),
    )
}

@Composable
private fun BarItem(
    @DrawableRes icon: Int,
    label: String,
    iconTint: androidx.compose.ui.graphics.Color,
    labelColor: androidx.compose.ui.graphics.Color,
    bold: Boolean,
    modifier: Modifier,
) {
    Column(
        modifier.fillMaxHeight(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Image(painterResource(icon), contentDescription = null, modifier = Modifier.size(22.dp), colorFilter = ColorFilter.tint(iconTint))
        Text(
            label,
            Modifier.padding(top = 2.dp),
            style = NatjangType.tab.copy(fontWeight = if (bold) FontWeight.Bold else FontWeight.Medium),
            color = labelColor,
        )
    }
}

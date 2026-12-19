package dev.forme.video.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import dev.forme.video.R
import dev.forme.video.data.FolderSort
import kotlin.math.abs

/** 끄는 동안에는 표시만 따라오고, 손을 놓을 때 한 번만 목록 순서를 바꾼다. */
@Composable
internal fun FolderSortControl(sort: FolderSort, choose: (FolderSort) -> Unit, modifier: Modifier = Modifier) {
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val target = if ((sort == FolderSort.NAME) != rtl) 1f else 0f
    var preview by remember { mutableStateOf<Float?>(null) }
    val position by animateFloatAsState(
        preview ?: target,
        if (preview == null) tween(220, easing = VideoEasing) else snap(),
        label = "folderSort",
    )
    val onChoose by rememberUpdatedState(choose)
    val colors = MaterialTheme.colorScheme
    Row(
        modifier.widthIn(max = 208.dp).selectableGroup()
            .clip(MaterialTheme.shapes.small).background(colors.surfaceVariant)
            .pointerInput(rtl) {
                fun previewAt(x: Float) {
                    preview = (x / size.width * 2 - 0.5f).coerceIn(0f, 1f)
                }
                detectHorizontalDragGestures(
                    onDragStart = { previewAt(it.x) },
                    onDragCancel = { preview = null },
                    onDragEnd = {
                        preview?.let { onChoose(if ((it >= 0.5f) != rtl) FolderSort.NAME else FolderSort.ADDED) }
                        preview = null
                    },
                    onHorizontalDrag = { change, _ -> previewAt(change.position.x) },
                )
            }
            .drawBehind {
                val fraction = position
                val inset = 4.dp.toPx()
                val travel = size.width / 2
                // 양 끝은 고정하고 가운데를 지날 때만 선택 면을 늘린다.
                val stretch = travel * 0.12f * (1 - abs(2 * fraction - 1))
                drawRoundRect(colors.primary.copy(alpha = 0.22f), Offset(inset + travel * fraction - stretch, inset),
                    Size(travel - 2 * inset + 2 * stretch, size.height - 2 * inset), CornerRadius(inset))
            },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        FolderSort.entries.forEach { option ->
            val selected = sort == option
            val name = if (option == FolderSort.ADDED) R.string.folder_sort_added else R.string.folder_sort_name
            Box(Modifier.weight(1f).selectable(selected, role = Role.RadioButton) { choose(option) }
                .heightIn(min = 48.dp).padding(horizontal = 8.dp, vertical = 6.dp),
                contentAlignment = Alignment.Center) {
                Text(stringResource(name), style = MaterialTheme.typography.labelLarge,
                    color = if (selected) colors.onSurface else colors.onSurfaceVariant)
            }
        }
    }
}

package dev.forme.gallery.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.forme.gallery.library.GallerySort
import dev.forme.gallery.library.SortKey

@Composable
fun GallerySortMenu(sort: GallerySort, onSort: (GallerySort) -> Unit) {
    var open by remember { mutableStateOf(false) }
    fun choose(value: GallerySort) {
        onSort(value)
        open = false
    }
    Box {
        TextButton(onClick = { open = true }) {
            Text("정렬", style = NatjangType.unit, color = Natjang.colors.ink)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            SortKey.entries.forEach { key ->
                DropdownMenuItem(
                    text = { Text(key.label) },
                    trailingIcon = { if (key == sort.key) Text("✓") },
                    onClick = { choose(sort.copy(key = key)) },
                )
            }
            HorizontalDivider()
            listOf(false, true).forEach { reversed ->
                DropdownMenuItem(
                    text = { Text(sort.key.directionLabel(reversed)) },
                    trailingIcon = { if (reversed == sort.reversed) Text("✓") },
                    onClick = { choose(sort.withDirection(reversed)) },
                )
            }
        }
    }
}

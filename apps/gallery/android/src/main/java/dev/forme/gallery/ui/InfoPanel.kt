package dev.forme.gallery.ui

import android.content.ContentResolver
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.exifinterface.media.ExifInterface
import dev.forme.gallery.library.ExposureLabels
import dev.forme.gallery.library.Labels
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.MediaKind
import dev.forme.gallery.library.PhotoExif
import dev.forme.gallery.library.contentUri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException
import java.time.Instant
import java.time.ZoneId

/**
 * 사진 정보(InfoPanel.tsx의 순서): 날짜, 시각, 파일 이름, 형식 배지가 붙은 촬영 기기 줄, 해상도와 용량, 노출 다섯 칸.
 * 장소 이름을 뺐으므로 위치는 읽지도 보이지도 않는다(ACCESS_MEDIA_LOCATION을 요청하지 않는다).
 */
@Composable
fun InfoPanel(item: MediaItem, labels: Labels, zone: ZoneId, modifier: Modifier = Modifier) {
    val resolver = LocalContext.current.contentResolver
    val exif by produceState<PhotoExif?>(null, item.id, item.modifiedSeconds) {
        value = if (item.kind == MediaKind.PHOTO) withContext(Dispatchers.IO) { readExif(resolver, item) } else null
    }
    val taken = Instant.ofEpochMilli(item.takenAtMillis).atZone(zone)
    val facts = buildList {
        if (item.kind == MediaKind.PHOTO && item.width > 0 && item.height > 0) add(ExposureLabels.megapixels(item.width, item.height))
        if (item.width > 0 && item.height > 0) add("${item.width} x ${item.height}")
        if (item.kind == MediaKind.VIDEO) add(Labels.duration(item.durationMillis))
        if (item.sizeBytes > 0) add(Labels.fileSize(item.sizeBytes))
    }
    Column(
        modifier
            .verticalScroll(rememberScrollState())
            .padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 20.dp),
    ) {
        Text(labels.fullDay(taken.toLocalDate()), style = NatjangType.sectionTitle, color = Natjang.colors.ink)
        Text(Labels.time(taken.toLocalTime()), Modifier.padding(top = 2.dp), style = NatjangType.bar, color = Natjang.colors.muted)
        Text(item.displayName, Modifier.padding(top = 4.dp), style = NatjangType.small, color = Natjang.colors.muted)
        Column(
            Modifier
                .padding(top = 16.dp)
                .fillMaxWidth()
                .background(Natjang.colors.sunken, Natjang.shape),
        ) {
            Column(Modifier.padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        exif?.camera ?: "촬영 기기 정보 없음",
                        Modifier.weight(1f),
                        style = NatjangType.captionStrong,
                        color = Natjang.colors.ink,
                    )
                    val format = Labels.formatName(item.mimeType, item.displayName)
                    if (format.isNotEmpty()) FormatBadge(format)
                }
                val lens = listOfNotNull(exif?.focalLengthMm?.let(ExposureLabels::focal), exif?.aperture?.let(ExposureLabels::aperture))
                if (lens.isNotEmpty()) {
                    Text(lens.joinToString(" "), Modifier.padding(top = 4.dp), style = NatjangType.small, color = Natjang.colors.muted)
                }
                if (facts.isNotEmpty()) {
                    Text(facts.joinToString(" • "), Modifier.padding(top = 2.dp), style = NatjangType.small, color = Natjang.colors.muted)
                }
            }
            val current = exif
            if (current != null && current.hasExposure) ExposureRow(current)
        }
    }
}

@Composable
private fun FormatBadge(text: String) {
    Box(
        Modifier
            .border(1.dp, Natjang.colors.line, RoundedCornerShape(3.dp))
            .padding(horizontal = 6.dp, vertical = 1.dp),
    ) {
        Text(text, style = NatjangType.duration.copy(color = Natjang.colors.muted, shadow = null))
    }
}

/** 감도, 초점 거리, 노출 보정, 조리개, 셔터 다섯 칸. 값이 없는 칸은 "-" */
@Composable
private fun ExposureRow(exif: PhotoExif) {
    val cells = listOf(
        exif.iso?.let { "ISO $it" },
        exif.focalLengthMm?.let(ExposureLabels::focal),
        exif.exposureBias?.let(ExposureLabels::bias),
        exif.aperture?.let(ExposureLabels::aperture),
        exif.exposureSeconds?.let(ExposureLabels::shutter),
    )
    Box(
        Modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(Natjang.colors.line),
    )
    Row(Modifier.fillMaxWidth()) {
        cells.forEachIndexed { index, value ->
            if (index > 0) {
                Box(
                    Modifier
                        .width(1.dp)
                        .height(34.dp)
                        .background(Natjang.colors.line),
                )
            }
            Text(
                value ?: "-",
                Modifier
                    .weight(1f)
                    .padding(vertical = 8.dp),
                style = NatjangType.tiny,
                color = Natjang.colors.muted,
                textAlign = TextAlign.Center,
                maxLines = 1,
            )
        }
    }
}

/** 읽지 못하면(EXIF가 없는 형식, 깨진 파일, 권한 없음) null */
private fun readExif(resolver: ContentResolver, item: MediaItem): PhotoExif? = try {
    resolver.openInputStream(item.contentUri())?.use { stream ->
        val exif = ExifInterface(stream)
        PhotoExif(
            make = exif.getAttribute(ExifInterface.TAG_MAKE),
            model = exif.getAttribute(ExifInterface.TAG_MODEL),
            focalLengthMm = exif.getAttributeDouble(ExifInterface.TAG_FOCAL_LENGTH, Double.NaN).takeUnless(Double::isNaN),
            aperture = exif.getAttributeDouble(ExifInterface.TAG_F_NUMBER, Double.NaN).takeUnless(Double::isNaN),
            iso = exif.getAttributeInt(ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY, -1).takeIf { it > 0 },
            exposureSeconds = exif.getAttributeDouble(ExifInterface.TAG_EXPOSURE_TIME, Double.NaN).takeUnless { it.isNaN() || it <= 0 },
            exposureBias = exif.getAttributeDouble(ExifInterface.TAG_EXPOSURE_BIAS_VALUE, Double.NaN).takeUnless(Double::isNaN),
        )
    }
} catch (e: IOException) {
    null
} catch (e: SecurityException) {
    null
}

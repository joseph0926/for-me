package dev.forme.gallery.ui

import android.content.ContentResolver
import android.graphics.ImageDecoder
import android.net.Uri
import androidx.compose.animation.core.snap
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.sp
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.contentUri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.withContext
import me.saket.telephoto.subsamplingimage.SubSamplingImage
import me.saket.telephoto.subsamplingimage.SubSamplingImageErrorReporter
import me.saket.telephoto.subsamplingimage.SubSamplingImageSource
import me.saket.telephoto.subsamplingimage.rememberSubSamplingImageState
import me.saket.telephoto.subsamplingimage.util.canBeSubSampled
import me.saket.telephoto.zoomable.DoubleClickToZoomListener
import me.saket.telephoto.zoomable.ZoomSpec
import me.saket.telephoto.zoomable.ZoomableContentLocation
import me.saket.telephoto.zoomable.ZoomableState
import me.saket.telephoto.zoomable.rememberZoomableState
import me.saket.telephoto.zoomable.zoomable
import java.io.IOException
import kotlin.math.max
import kotlin.math.roundToInt

/** 화면에 맞춘 크기의 몇 배로 두 번 눌러 확대할지(화면 레퍼런스 Viewer.tsx의 zoomLevel). */
private const val DOUBLE_TAP_ZOOM = 2.5f

/** 손가락으로 벌려 확대할 수 있는 한도. 원본 크기에 대한 배율이다. */
private const val MAX_ZOOM = 4f

/** 이보다 크게 확대돼 있으면 확대한 상태로 본다. 끌어 닫기를 막고, 두 번 누르면 원래대로 돌아간다. */
private const val ZOOMED_ABOVE = 1.01f

/**
 * 사진 한 장. 나눠 읽을 수 있는 형식(JPEG, PNG, WebP, HEIF)은 Telephoto가 보이는 부분만 원본 화질로 읽고,
 * 나눠 읽지 못하는 형식(GIF, AVIF, SVG)은 화면 크기로 한 번 읽어 확대만 한다.
 * [current]가 아니게 된 장은 확대를 풀어 둔다. 다시 넘겨 왔을 때 처음 모습으로 보이게 하기 위해서다.
 */
@Composable
fun PhotoPage(
    item: MediaItem,
    preview: ImageBitmap?,
    current: Boolean,
    onTap: () -> Unit,
    onZoomedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val zoomState = rememberZoomableState(ZoomSpec(maxZoomFactor = MAX_ZOOM))
    val reportZoomed by rememberUpdatedState(onZoomedChange)
    LaunchedEffect(zoomState, current) {
        if (!current) {
            zoomState.resetZoom(animationSpec = snap())
            return@LaunchedEffect
        }
        snapshotFlow { zoomState.contentTransformation.scaleMetadata.userZoom > ZOOMED_ABOVE }
            .distinctUntilChanged()
            .collect { reportZoomed(it) }
    }

    var failed by remember(item.id, item.modifiedSeconds) { mutableStateOf(false) }
    // 미리 보기는 처음 만들 때의 격자 썸네일로 고정한다. 바뀔 때마다 원본을 다시 읽지 않게 하기 위해서다.
    val source = remember(item.id, item.modifiedSeconds) { SubSamplingImageSource.contentUri(item.contentUri(), preview) }
    val canSubSample by produceState<Boolean?>(null, source) {
        value = try {
            source.canBeSubSampled(context)
        } catch (e: IOException) {
            failed = true
            null
        } catch (e: SecurityException) {
            failed = true
            null
        }
    }

    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        when {
            failed -> Text("이 사진을 열 수 없습니다.", color = Color.White.copy(alpha = 0.7f), fontSize = 15.sp)
            canSubSample == true -> {
                // 기본 오류 보고는 디버그 빌드에서 앱을 멈추므로, 깨진 파일을 안내 문구로 바꾸는 보고를 넘긴다.
                val errorReporter = remember(source) {
                    object : SubSamplingImageErrorReporter {
                        override fun onImageLoadingFailed(e: IOException, imageSource: SubSamplingImageSource) {
                            failed = true
                        }
                    }
                }
                val imageState = rememberSubSamplingImageState(source, zoomState, errorReporter = errorReporter)
                SubSamplingImage(
                    state = imageState,
                    contentDescription = null,
                    modifier = Modifier
                        .fillMaxSize()
                        .zoomable(zoomState, onClick = { onTap() }, onDoubleClick = DoubleTapZoom),
                )
            }
            canSubSample == false -> WholeImage(item, zoomState, onTap, onFailed = { failed = true })
            preview != null -> Image(preview, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
        }
    }
}

/** 나눠 읽지 못하는 형식. 긴 변을 화면의 긴 변에 맞춰 한 번 읽는다. 움직이는 GIF는 첫 장면만 보인다. */
@Composable
private fun WholeImage(item: MediaItem, zoomState: ZoomableState, onTap: () -> Unit, onFailed: () -> Unit) {
    val resolver = LocalContext.current.contentResolver
    val longestSidePx = with(LocalWindowInfo.current.containerSize) { max(width, height) }.coerceAtLeast(1)
    val bitmap by produceState<ImageBitmap?>(null, item.id, item.modifiedSeconds) {
        value = withContext(Dispatchers.IO) { decodeWhole(resolver, item.contentUri(), longestSidePx) }
        if (value == null) onFailed()
    }
    val image = bitmap ?: return
    LaunchedEffect(image) {
        zoomState.setContentLocation(
            ZoomableContentLocation.scaledInsideAndCenterAligned(Size(image.width.toFloat(), image.height.toFloat())),
        )
    }
    Image(
        bitmap = image,
        contentDescription = null,
        contentScale = ContentScale.Inside,
        modifier = Modifier
            .fillMaxSize()
            .zoomable(zoomState, onClick = { onTap() }, onDoubleClick = DoubleTapZoom),
    )
}

/** 읽지 못하면(깨졌거나 사라졌거나 권한이 없으면) null. 회전 정보는 디코더가 반영한다. */
private fun decodeWhole(resolver: ContentResolver, uri: Uri, longestSidePx: Int): ImageBitmap? = try {
    ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
        val longest = max(info.size.width, info.size.height)
        if (longest > longestSidePx) {
            val scale = longestSidePx.toFloat() / longest
            decoder.setTargetSize(
                (info.size.width * scale).roundToInt().coerceAtLeast(1),
                (info.size.height * scale).roundToInt().coerceAtLeast(1),
            )
        }
    }.asImageBitmap()
} catch (e: IOException) {
    null
} catch (e: SecurityException) {
    null
}

/**
 * 두 번 누르면 누른 자리를 중심으로 화면에 맞춘 크기의 [DOUBLE_TAP_ZOOM]배로 확대하고, 확대돼 있으면 원래대로 돌린다.
 * Telephoto 기본 동작은 최대 배율(원본 기준)까지 가므로 큰 사진에서 너무 크게 확대된다.
 */
private object DoubleTapZoom : DoubleClickToZoomListener {
    override suspend fun onDoubleClick(state: ZoomableState, centroid: Offset) {
        val transformation = state.contentTransformation
        if (!transformation.isSpecified) return
        val metadata = transformation.scaleMetadata
        if (metadata.userZoom > ZOOMED_ABOVE) {
            state.resetZoom()
        } else {
            state.zoomTo(zoomFactor = metadata.initialScale.scaleX * DOUBLE_TAP_ZOOM, centroid = centroid)
        }
    }
}

package dev.forme.gallery.ui

import android.view.TextureView
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem as PlayerItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import dev.forme.gallery.R
import dev.forme.gallery.library.Labels
import dev.forme.gallery.library.MediaItem
import dev.forme.gallery.library.contentUri
import kotlinx.coroutines.delay

/** 재생 중 위치 표시를 고치는 간격 */
private const val POSITION_TICK_MILLIS = 200L

/**
 * 동영상 한 개. 재생기는 사진 보기 전체가 하나를 쓰고, 넘겨서 가운데 온([current]) 장에만 붙인다.
 * 처음에는 썸네일과 재생 단추를 보이고 누르면 튼다(화면 레퍼런스 Viewer.tsx). 재생 막대는 위치만 보여 준다.
 */
@Composable
fun VideoPage(
    item: MediaItem,
    player: Player,
    current: Boolean,
    controlsVisible: Boolean,
    thumbnails: ThumbnailLoader,
    onTap: () -> Unit,
    /** 조작 막대를 화면 아래(내비게이션 막대 위)에서 띄우는 거리. 사진 보기의 아래 단추 줄 위에 둔다. */
    controlsBottom: Dp,
    modifier: Modifier = Modifier,
) {
    var playing by remember(item.id) { mutableStateOf(false) }
    var failed by remember(item.id) { mutableStateOf(false) }
    var ended by remember(item.id) { mutableStateOf(false) }
    var firstFrameShown by remember(item.id) { mutableStateOf(false) }
    var positionMillis by remember(item.id) { mutableLongStateOf(0L) }
    var videoWidth by remember(item.id) { mutableIntStateOf(0) }
    var videoHeight by remember(item.id) { mutableIntStateOf(0) }
    val textureView = remember { mutableStateOf<TextureView?>(null) }
    val view = textureView.value

    // 가운데 온 장에만 재생기를 붙인다. 넘기거나 사진 보기를 닫으면 멈추고 떼어 낸다.
    DisposableEffect(current, view, item.id) {
        if (!current || view == null) return@DisposableEffect onDispose { }
        playing = false
        ended = false
        failed = false
        firstFrameShown = false
        positionMillis = 0L
        val listener = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                failed = true
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                playing = isPlaying
            }

            override fun onPlaybackStateChanged(state: Int) {
                ended = state == Player.STATE_ENDED
                if (ended) positionMillis = player.duration.coerceAtLeast(0)
            }

            override fun onRenderedFirstFrame() {
                firstFrameShown = true
            }

            override fun onVideoSizeChanged(size: VideoSize) {
                videoWidth = (size.width * size.pixelWidthHeightRatio).toInt()
                videoHeight = size.height
            }
        }
        player.pause()
        player.addListener(listener)
        player.setVideoTextureView(view)
        player.setMediaItem(PlayerItem.fromUri(item.contentUri()))
        player.prepare()
        onDispose {
            player.removeListener(listener)
            player.stop()
            player.clearMediaItems()
            player.clearVideoTextureView(view)
            playing = false
        }
    }

    LaunchedEffect(playing) {
        while (playing) {
            positionMillis = player.currentPosition
            delay(POSITION_TICK_MILLIS)
        }
    }

    fun toggle() {
        when {
            failed -> {
                failed = false
                player.prepare()
                player.play()
            }
            playing -> player.pause()
            ended -> {
                player.seekTo(0)
                player.play()
            }
            else -> player.play()
        }
    }

    val screenWidthPx = LocalWindowInfo.current.containerSize.width.coerceAtLeast(1)
    Box(
        modifier
            .fillMaxSize()
            .pointerInput(Unit) { detectTapGestures(onTap = { onTap() }) },
        contentAlignment = Alignment.Center,
    ) {
        if (current) {
            val ratio = if (videoWidth > 0 && videoHeight > 0) videoWidth.toFloat() / videoHeight else null
            AndroidView(
                factory = { context -> TextureView(context).also { textureView.value = it } },
                modifier = if (ratio != null) Modifier.aspectRatio(ratio) else Modifier.fillMaxSize(),
                // 떼어 낸 화면에 재생기를 다시 붙이지 않도록, 다음에 가운데 올 때는 새로 만든 화면만 쓴다.
                onRelease = { released -> if (textureView.value === released) textureView.value = null },
            )
        }
        // 첫 장면이 그려지기 전과 다른 장으로 넘긴 뒤에는 썸네일을 둔다.
        if (!current || !firstFrameShown) {
            MediaThumbnail(
                item,
                thumbnails,
                screenWidthPx,
                Modifier.fillMaxSize(),
                contentScale = ContentScale.Fit,
                background = Color.Transparent,
            )
        }
        if (failed && current) {
            Column(
                Modifier.background(Color.Black.copy(alpha = 0.8f), RoundedCornerShape(6.dp)).padding(12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("동영상을 읽지 못했습니다.", color = Color.White)
                TextButton(onClick = ::toggle) { Text("다시 시도", color = Color.White) }
            }
        } else if (!playing && controlsVisible) {
            IconButton(
                onClick = ::toggle,
                modifier = Modifier
                    .size(64.dp)
                    .background(Color.Black.copy(alpha = 0.45f), CircleShape),
            ) {
                Image(painterResource(R.drawable.natjang_play), contentDescription = "재생", modifier = Modifier.size(28.dp))
            }
        }
        AnimatedVisibility(
            visible = controlsVisible && !failed,
            enter = fadeIn(tween(NatjangMotion.QUICK_MILLIS)),
            exit = fadeOut(tween(NatjangMotion.QUICK_MILLIS)),
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            val total = item.durationMillis.takeIf { it > 0 } ?: player.duration.coerceAtLeast(0)
            PlaybackBar(playing, positionMillis, total, controlsBottom, ::toggle)
        }
    }
}

/** 재생과 멈춤, 지난 시간, 위치 막대, 전체 길이 */
@Composable
private fun PlaybackBar(playing: Boolean, positionMillis: Long, totalMillis: Long, bottom: Dp, onToggle: () -> Unit) {
    val progress = if (totalMillis > 0) (positionMillis.toFloat() / totalMillis).coerceIn(0f, 1f) else 0f
    Row(
        Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(start = 8.dp, end = 16.dp, bottom = bottom),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onToggle) {
            Image(
                painterResource(if (playing) R.drawable.natjang_pause else R.drawable.natjang_play),
                contentDescription = if (playing) "일시정지" else "재생",
                modifier = Modifier.size(20.dp),
            )
        }
        Text(Labels.duration(positionMillis), Modifier.width(44.dp), color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        Box(
            Modifier
                .weight(1f)
                .height(3.dp)
                .clip(RoundedCornerShape(2.dp))
                .background(Color.White.copy(alpha = 0.3f)),
        ) {
            Box(
                Modifier
                    .fillMaxHeight()
                    .fillMaxWidth(progress)
                    .background(Color.White),
            )
        }
        Text(
            Labels.duration(totalMillis),
            Modifier
                .width(44.dp)
                .padding(start = 8.dp),
            color = Color.White,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

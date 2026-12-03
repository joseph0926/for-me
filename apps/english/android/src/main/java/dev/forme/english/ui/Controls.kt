package dev.forme.english.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.tween
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.forme.english.pack.markedParts
import dev.forme.english.speech.Speech
import dev.forme.english.speech.SpeechState
import kotlinx.coroutines.delay

// 학습 화면들이 함께 쓰는 요소. 값은 완성작 "밑줄" src/ui.tsx에서 옮긴다.
// 버튼 값은 /tastepin 버튼 컴포넌트에서 고른 값이다(2026-11-29 사용자 요청 "버튼만 /tastepin 으로 수정").

private val ButtonShape = RoundedCornerShape(6.dp)

/** 다음 문제로 넘어갈 때 문제가 밀리는 거리(완성작 slide의 24px). */
@Composable
fun rememberSlideDistance(): Int = with(androidx.compose.ui.platform.LocalDensity.current) { 24.dp.roundToPx() }

/** 누르는 동안 0.95배로 줄어드는 반응. 쓸 수 없으면 0.4로 흐리게 둔다. */
@Composable
internal fun Modifier.pressable(enabled: Boolean, role: Role, onClick: () -> Unit): Modifier {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        if (pressed) Motion.PRESSED_SCALE else 1f,
        tween(Motion.PRESS_MS, easing = Motion.PressEase),
        label = "press",
    )
    return this
        .graphicsLayer {
            scaleX = scale
            scaleY = scale
        }
        .alpha(if (enabled) 1f else 0.4f)
        .clickable(interaction, indication = null, enabled = enabled, role = role, onClick = onClick)
}

/** 주 버튼은 본문색(먹색)으로 채우고 글자는 표면색이다. 어두운 화면에서는 밝은 면과 어두운 글자로 뒤집힌다. */
@Composable
fun PrimaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val colors = EnglishTheme.colors
    Box(
        modifier = modifier
            .height(44.dp)
            .pressable(enabled, Role.Button, onClick)
            .background(colors.ink, ButtonShape)
            .padding(horizontal = 18.dp),
        contentAlignment = Alignment.Center,
    ) {
        // Spoqa Han Sans Neo에 600 굵기 파일이 없어 700으로 그린다(완성작과 같음)
        Text(text, style = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Bold, color = colors.surface))
    }
}

/** 보조 버튼은 투명한 바탕에 1dp 테두리와 본문색 글자다. */
@Composable
fun SecondaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val colors = EnglishTheme.colors
    Box(
        modifier = modifier
            .height(44.dp)
            .pressable(enabled, Role.Button, onClick)
            .border(1.dp, colors.line, ButtonShape)
            .padding(horizontal = 18.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Bold, color = colors.ink))
    }
}

/** 36dp 아이콘 버튼. 바탕 없이 아이콘만 두고, active면 먹색 면으로 뒤집힌다(읽는 중인 소리 단추). */
@Composable
fun IconAction(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    active: Boolean = false,
    iconSize: Int = 20,
    tint: androidx.compose.ui.graphics.Color = EnglishTheme.colors.ink,
) {
    val colors = EnglishTheme.colors
    Box(
        modifier = modifier
            .size(36.dp)
            .semantics { contentDescription = label }
            .pressable(enabled, Role.Button, onClick)
            .background(if (active) colors.ink else androidx.compose.ui.graphics.Color.Transparent, ButtonShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = if (active) colors.surface else tint, modifier = Modifier.size(iconSize.dp))
    }
}

/** 소리 단추. 영어 음성을 쓸 수 없으면 꺼지고, 자기 글을 읽는 동안은 다시 누르면 멈춘다. */
@Composable
fun SpeakButton(text: String, label: String, speech: Speech) {
    val status by speech.status.collectAsStateWithLifecycle()
    val speaking by speech.speaking.collectAsStateWithLifecycle()
    val isSpeaking = speaking == text
    IconAction(
        icon = EnglishIcons.Speaker,
        label = if (isSpeaking) "$label 멈추기" else label,
        onClick = { speech.toggle(text) },
        enabled = status == SpeechState.Ready,
        active = isSpeaking,
    )
}

/** 문제 화면 맨 위: 닫기, 진행 막대, 진행 수. label을 주면 진행 수 자리에 대신 보인다(같은 날 다시 묻기). */
@Composable
fun SessionTop(done: Int, total: Int, label: String?, onClose: () -> Unit, endAction: @Composable () -> Unit = {}) {
    val colors = EnglishTheme.colors
    val ratio = if (total == 0) 0f else (done.toFloat() / total).coerceAtMost(1f)
    val filled by animateFloatAsState(ratio, tween(Motion.BAND_MS, easing = Motion.Settle), label = "progress")
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 10.dp, end = 16.dp, top = 12.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        IconAction(EnglishIcons.Close, "닫기", onClose, iconSize = 24, tint = colors.muted)
        Box(
            modifier = Modifier
                .weight(1f)
                .height(12.dp)
                .clip(RoundedCornerShape(percent = 50))
                .background(colors.backdrop)
                .semantics { contentDescription = "진행 $done/$total" },
        ) {
            if (filled > 0f) {
                Box(
                    Modifier
                        .fillMaxHeight()
                        .fillMaxWidth(filled)
                        .clip(RoundedCornerShape(percent = 50))
                        .background(colors.accent),
                )
            }
        }
        Text(
            label ?: "$done/$total",
            modifier = Modifier.widthIn(min = 40.dp),
            style = TextStyle(
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
                color = colors.muted,
                fontFeatureSettings = TABULAR_NUMBERS,
                textAlign = androidx.compose.ui.text.style.TextAlign.End,
            ),
        )
        endAction()
    }
}

enum class ChoiceState { Idle, Answer, Wrong }

/**
 * 단어 복습과 지문 문제가 함께 쓰는 선택지. 테두리 대신 옅게 채운 줄이고, 열릴 때 차례로 올라온다.
 * 채점되면 정답 줄은 초록으로 칠하고 체크가 찍히며, 고른 오답 줄은 빨강으로 칠하고 짧게 좌우로 흔들린다.
 */
@Composable
fun ChoiceRow(index: Int, text: String, state: ChoiceState, enabled: Boolean, onClick: () -> Unit) {
    val colors = EnglishTheme.colors
    val rise = remember { Animatable(12f) }
    LaunchedEffect(Unit) {
        delay((index * Motion.CHOICE_STAGGER_MS).toLong())
        rise.animateTo(0f, tween(Motion.RISE_MS, easing = Motion.Settle))
    }
    val shake = remember { Animatable(0f) }
    LaunchedEffect(state) {
        if (state == ChoiceState.Wrong) {
            shake.animateTo(
                0f,
                keyframes {
                    durationMillis = Motion.SHAKE_MS
                    -6f at Motion.SHAKE_MS / 4
                    5f at Motion.SHAKE_MS / 2
                    -3f at Motion.SHAKE_MS * 3 / 4
                },
            )
        }
    }
    val background by animateColorAsState(
        when (state) {
            ChoiceState.Answer -> colors.rightSoft
            ChoiceState.Wrong -> colors.wrongSoft
            ChoiceState.Idle -> colors.card
        },
        tween(180),
        label = "choiceBackground",
    )
    val content = when (state) {
        ChoiceState.Answer -> colors.right
        ChoiceState.Wrong -> colors.wrong
        ChoiceState.Idle -> colors.ink
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .graphicsLayer {
                translationY = rise.value.dp.toPx()
                translationX = shake.value.dp.toPx()
            }
            .clip(RoundedCornerShape(12.dp))
            .background(background)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(text, modifier = Modifier.weight(1f), style = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.Medium, color = content))
        AnimatedVisibility(state != ChoiceState.Idle, enter = scaleIn(tween(Motion.BAND_MS, easing = Motion.Settle), initialScale = 0.4f)) {
            Icon(
                if (state == ChoiceState.Answer) EnglishIcons.Check else EnglishIcons.Close,
                contentDescription = if (state == ChoiceState.Answer) "정답" else "고른 오답",
                tint = content,
                modifier = Modifier
                    .padding(start = 12.dp)
                    .size(20.dp),
            )
        }
    }
}

enum class ResultKind { Right, Wrong }

/**
 * 답을 낸 뒤 아래 전체 폭으로 올라오는 띠. r1처럼 선 없이 상태색을 옅게 칠한 면 하나로 맞음과 틀림을 나누고
 * 화면 폭을 채운다(2026-11-29 사용자 피드백으로 위쪽 선을 뺌). 안에 결과와 계속하기 단추를 둔다.
 */
@Composable
fun ResultBand(kind: ResultKind?, title: String, onContinue: () -> Unit, modifier: Modifier = Modifier, body: @Composable ColumnScope.() -> Unit) {
    val colors = EnglishTheme.colors
    // 띠가 내려가는 동안에도 마지막 결과를 그대로 보여 준다
    var shown by remember { mutableStateOf(kind ?: ResultKind.Right) }
    if (kind != null) shown = kind
    AnimatedVisibility(
        visible = kind != null,
        modifier = modifier,
        enter = slideInVertically(tween(Motion.BAND_MS, easing = Motion.Settle)) { it },
        exit = slideOutVertically(tween(Motion.BAND_MS, easing = Motion.Settle)) { it },
    ) {
        val tone = if (shown == ResultKind.Right) colors.right else colors.wrong
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(if (shown == ResultKind.Right) colors.rightSoft else colors.wrongSoft)
                .navigationBarsPadding()
                .padding(20.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(if (shown == ResultKind.Right) EnglishIcons.Check else EnglishIcons.Close, contentDescription = null, tint = tone, modifier = Modifier.size(24.dp))
                Text(title, style = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.Bold, color = tone))
            }
            Column(
                modifier = Modifier.padding(top = 8.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                content = body,
            )
            PrimaryButton("계속하기", onContinue, Modifier.fillMaxWidth())
        }
    }
}

/** 결과 띠 안의 한 줄 글. */
@Composable
fun BandText(text: String, muted: Boolean = false) {
    val colors = EnglishTheme.colors
    Text(
        text,
        style = TextStyle(fontSize = if (muted) 14.sp else 15.sp, lineHeight = if (muted) 21.sp else 24.sp, color = if (muted) colors.muted else colors.ink),
    )
}

/** 헷갈리기 쉬운 쓰임을 설명하는 노란 칸. */
@Composable
fun NoteBox(text: String) {
    val colors = EnglishTheme.colors
    Text(
        text,
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.note, RoundedCornerShape(5.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        style = TextStyle(fontSize = 14.sp, lineHeight = 22.sp, color = colors.ink),
    )
}

/** 답을 낸 뒤 문장 아래에 붙는 다음 복습 시점(r2). */
@Composable
fun NextReviewBadge(label: String) {
    val colors = EnglishTheme.colors
    Box(
        modifier = Modifier
            .height(28.dp)
            .background(colors.backdrop, RoundedCornerShape(percent = 50))
            .padding(horizontal = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Bold, color = colors.ink))
    }
}

/**
 * [[단어]]로 표시한 목표 단어만 굵게 쓰고 형광 칠한 문장. 문장이 화면에 들어오면 칠이 왼쪽에서 오른쪽으로 그어진다.
 * 칠은 글자 뒤에 그리는 장식이라 문장은 처음부터 보인다.
 */
@Composable
fun MarkedSentence(text: String, style: TextStyle, modifier: Modifier = Modifier) {
    val colors = EnglishTheme.colors
    val target = markedParts(text).firstOrNull()
    val start = text.indexOf("[[")
    val plain = buildAnnotatedString {
        if (target == null || start < 0) {
            append(text)
        } else {
            append(text.substring(0, start))
            withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = colors.ink)) { append(target) }
            append(text.substring(start + target.length + 4))
        }
    }
    val range = if (target == null || start < 0) null else start until start + target.length
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
    val sweep = remember(text) { Animatable(0f) }
    LaunchedEffect(text) {
        delay(Motion.SWEEP_DELAY_MS.toLong())
        sweep.animateTo(1f, tween(Motion.SWEEP_MS, easing = Motion.Settle))
    }
    Text(
        plain,
        modifier = modifier.drawBehind {
            val result = layout ?: return@drawBehind
            if (range == null || sweep.value == 0f) return@drawBehind
            // 목표 단어가 줄을 넘어가면 줄마다 따로 칠한다
            val boxes = range.map { result.getBoundingBox(it) }.groupBy { it.top }
            boxes.values.forEach { line ->
                val left = line.minOf { it.left } - 2.dp.toPx()
                val right = line.maxOf { it.right } + 2.dp.toPx()
                val top = line.first().top + line.first().height * 0.12f
                val bottom = line.first().bottom - line.first().height * 0.04f
                drawRoundRect(
                    color = colors.mark,
                    topLeft = Offset(left, top),
                    size = Size((right - left) * sweep.value, bottom - top),
                    cornerRadius = CornerRadius(3.dp.toPx()),
                )
            }
        },
        style = style,
        onTextLayout = { layout = it },
    )
}

package dev.forme.english.ui

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import dev.forme.english.study.DailyAchievement
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import dev.forme.english.R
import dev.forme.english.study.TaskKind
import dev.forme.english.study.TodayPlan
import dev.forme.english.study.ReadingOption
import dev.forme.english.study.UNLOCK_PASSAGES
import dev.forme.english.study.UNLOCK_SCORE
import dev.forme.english.study.TodayTask

// 홈(오늘). 완성작 "밑줄" screens/Home.tsx의 배치와 값을 옮긴다(r7 오늘 학습 홈).
// 진행 수는 원 안에, 연속 일수는 원 옆에 두고, 할 일은 상자 대신 색이 다른 판을 겹쳐 쌓는다.

// 판이 다음 판 아래로 접혀 들어가는 깊이. 가려지는 만큼 판 아래쪽에 여백을 더 둔다.
private val Tuck = 24.dp
private val SlabHeight = 150.dp
private val SlabShape = RoundedCornerShape(20.dp)

@Composable
fun HomeScreen(
    plan: TodayPlan,
    onStart: (TodayTask) -> Unit,
    achievement: DailyAchievement?,
    onCelebrated: () -> Unit,
    homeRequest: Int,
    modifier: Modifier = Modifier,
) {
    var settings by rememberSaveable(homeRequest) { mutableStateOf(false) }
    BackHandler(enabled = settings) { settings = false }
    val colors = EnglishTheme.colors
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.surface)
            .verticalScroll(rememberScrollState())
            .padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 24.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                "오늘",
                modifier = Modifier.weight(1f),
                style = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em),
            )
            Row(
                modifier = Modifier.weight(1.5f, fill = false).padding(start = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Image(
                    painter = painterResource(R.drawable.lineglow_mark),
                    contentDescription = null,
                    modifier = Modifier.size(width = 25.dp, height = 11.dp),
                )
                Text(
                    stringResource(R.string.app_name),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold),
                )
            }
            Spacer(Modifier.width(12.dp))
            ReminderButton(settings) { settings = !settings }
        }
        if (settings) StudyReminder(plan.studiedToday)
        Row(
            modifier = Modifier.padding(top = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            ProgressRing(done = plan.doneCount, total = plan.goalCount)
            Box {
                Streak(days = plan.streakDays, studiedToday = plan.studiedToday)
                if (achievement != null && !achievement.milestone) {
                    DailyGlow(achievement, onCelebrated, Modifier.matchParentSize())
                }
            }
        }
        TaskSlabs(plan.tasks, onStart, Modifier.padding(top = 28.dp))
        plan.practice?.let { task ->
            SecondaryButton(task.practiceLabel, { onStart(task) }, Modifier.fillMaxWidth().padding(top = 12.dp))
        }
    }
    if (achievement?.milestone == true) {
        DailyGlow(achievement, onCelebrated, Modifier.fillMaxSize())
    }
}

@Composable
private fun Streak(days: Int, studiedToday: Boolean) {
    val colors = EnglishTheme.colors
    Column {
        // 기록 화면과 같은 "N일 연속" 순서로 쓴다
        Text(
            buildAnnotatedString {
                withStyle(SpanStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, color = colors.ink, fontFeatureSettings = TABULAR_NUMBERS)) {
                    append(days.toString())
                }
                append("일 연속")
            },
            style = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Medium, color = colors.muted),
        )
        // 진행 수는 원 안에 있으니, 옆에는 연속 일수가 어떻게 이어지는지만 적는다(학습 하나를 마치면 오늘이 더해진다)
        Text(
            if (studiedToday) "오늘도 이어졌어요" else "하나만 마쳐도 오늘이 이어져요",
            modifier = Modifier.padding(top = 4.dp),
            style = TextStyle(fontSize = 14.sp, color = colors.muted),
        )
    }
}

/** 아무것도 마치지 않은 0일 때도 원이 보이도록 바탕 고리를 선 색으로 칠한다. 진행 고리만 0에서부터 그려진다(장식이라 움직여도 됨). */
@Composable
private fun ProgressRing(done: Int, total: Int) {
    val colors = EnglishTheme.colors
    val ratio = if (total == 0) 0f else done.toFloat() / total
    val drawn = remember { Animatable(0f) }
    LaunchedEffect(ratio) { drawn.animateTo(ratio, tween(Motion.DRAW_MS, easing = Motion.Settle)) }

    Box(modifier = Modifier.size(96.dp), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val stroke = 8.dp.toPx()
            val radius = 40.dp.toPx()
            val topLeft = Offset(center.x - radius, center.y - radius)
            val arcSize = Size(radius * 2, radius * 2)
            drawCircle(colors.line, radius = radius, style = Stroke(stroke))
            if (drawn.value > 0f) {
                drawArc(
                    color = colors.accent,
                    startAngle = -90f,
                    sweepAngle = 360f * drawn.value,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(stroke, cap = StrokeCap.Round),
                )
            }
        }
        Text(
            buildAnnotatedString {
                append(done.toString())
                withStyle(SpanStyle(fontSize = 17.sp, color = colors.muted)) { append("/$total") }
            },
            style = TextStyle(fontSize = 24.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = TABULAR_NUMBERS),
        )
    }
}

// 다음에 할 일 하나만 노랑(주 단추와 같은 역할), 나머지는 먹색과 흰 판으로 번갈아 두고, 마친 일은 바탕에 가까운 판으로 물러난다.
private enum class SlabTone { Next, Ink, Paper, Done }

private fun slabTones(tasks: List<TodayTask>): List<SlabTone> {
    var undoneSeen = 0
    return tasks.map { task ->
        if (!task.canStart) return@map SlabTone.Done
        if (task.readingOption == ReadingOption.Optional) return@map SlabTone.Paper
        undoneSeen += 1
        when {
            undoneSeen == 1 -> SlabTone.Next
            undoneSeen % 2 == 0 -> SlabTone.Ink
            else -> SlabTone.Paper
        }
    }
}

private data class SlabColors(val background: Color, val pressed: Color, val content: Color, val pill: Color, val onPill: Color)

@Composable
private fun slabColors(tone: SlabTone): SlabColors {
    val colors = EnglishTheme.colors
    return when (tone) {
        SlabTone.Next -> SlabColors(colors.accent, colors.accentPress, colors.onAccent, colors.onAccent, colors.accent)
        SlabTone.Ink -> SlabColors(colors.ink, colors.ink, colors.surface, colors.surface, colors.ink)
        SlabTone.Paper -> SlabColors(colors.card, colors.card, colors.ink, colors.ink, colors.surface)
        SlabTone.Done -> SlabColors(colors.backdrop, colors.backdrop, colors.muted, colors.backdrop, colors.muted)
    }
}

@Composable
private fun TaskSlabs(tasks: List<TodayTask>, onStart: (TodayTask) -> Unit, modifier: Modifier = Modifier) {
    val tones = slabTones(tasks)
    // 판이 Tuck만큼 다음 판 아래로 들어가도록 겹친다. 뒤에 오는 판이 위에 그려진다.
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(-Tuck)) {
        tasks.forEachIndexed { index, task ->
            TaskSlab(
                task = task,
                tone = tones[index],
                isLast = index == tasks.lastIndex,
                onClick = { onStart(task) },
                modifier = Modifier.zIndex(index.toFloat()),
            )
        }
    }
}

@Composable
private fun TaskSlab(task: TodayTask, tone: SlabTone, isLast: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val slab = slabColors(tone)
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val press = tween<Float>(Motion.PRESS_MS, easing = Motion.PressEase)
    val scale by animateFloatAsState(if (pressed) Motion.PRESSED_SCALE else 1f, press, label = "slabScale")
    val background by animateColorAsState(if (pressed) slab.pressed else slab.background, tween(Motion.PRESS_MS), label = "slabColor")
    val extra = if (isLast) 0.dp else Tuck

    Column(
        modifier = modifier
            .fillMaxWidth()
            .height(SlabHeight + extra)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            }
            .shadow(10.dp, SlabShape, clip = false, spotColor = Color.Black.copy(alpha = 0.45f))
            .background(background, SlabShape)
            .clickable(interaction, indication = null, enabled = task.canStart, role = Role.Button, onClick = onClick)
            .padding(start = 24.dp, end = 24.dp, top = 20.dp, bottom = 20.dp + extra),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
            Column(modifier = Modifier.weight(1f)) {
                if (tone == SlabTone.Next) {
                    Text(
                        "다음에 할 일",
                        modifier = Modifier.alpha(0.7f),
                        style = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Bold, color = slab.content),
                    )
                }
                Text(
                    taskTitle(task),
                    modifier = Modifier.padding(top = 2.dp),
                    style = TextStyle(
                        fontSize = 26.sp,
                        lineHeight = 32.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.02).em,
                        color = slab.content,
                    ),
                )
            }
            if (task.canStart) {
                Icon(
                    EnglishIcons.Arrow,
                    contentDescription = null,
                    tint = slab.content,
                    modifier = Modifier
                        .padding(top = 4.dp)
                        .size(24.dp)
                        .alpha(0.8f),
                )
            }
        }
        val option = task.readingOption
        if (option != null && !task.done) {
            val label = when (option) {
                is ReadingOption.Locked -> "잠김  짧은 글 ${option.passages}/${UNLOCK_PASSAGES}편\n최근 정답 ${option.correct}개 (해제 기준 ${UNLOCK_SCORE}개)"
                ReadingOption.Optional -> "선택한 긴 글도 독해 시간에 포함돼요"
                ReadingOption.TimeReached -> "오늘 독해를 마쳤어요"
            }
            Text(label, style = TextStyle(fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium, color = slab.content))
        } else if (task.done) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(EnglishIcons.Check, contentDescription = null, tint = EnglishTheme.colors.right, modifier = Modifier.size(20.dp))
                Spacer(Modifier.size(8.dp))
                Text(if (task.canStart) "10분 목표 완료  /  복습 계속하기" else "마쳤어요", style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold, color = EnglishTheme.colors.right))
            }
        } else {
            // r7의 검은 수량 알약. 판 색과 반대 색으로 칠해 어느 판에서도 읽힌다
            Text(
                remainingLabel(task),
                modifier = Modifier
                    .background(slab.pill, RoundedCornerShape(percent = 50))
                    .padding(horizontal = 12.dp, vertical = 4.dp),
                style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold, color = slab.onPill, fontFeatureSettings = TABULAR_NUMBERS),
            )
        }
    }
}

private fun taskTitle(task: TodayTask) = when (task.kind) {
    TaskKind.Retry -> "오늘 막힌 단어 다시 연습"
    TaskKind.Review -> "단어 복습"
    TaskKind.Short -> "짧은 글"
    TaskKind.Reading -> "오늘의 지문"
    TaskKind.Learn -> if (task.done) "단어" else "새 단어 익히기"
}

private fun remainingLabel(task: TodayTask): String {
    val minutesLeft = (task.secondsLeft + 59) / 60
    return when (task.kind) {
        TaskKind.Retry -> "${task.remaining}개 다시 연습"
        TaskKind.Review, TaskKind.Learn -> "${task.remaining}개 연습  /  단어 ${minutesLeft}분 남음"
        TaskKind.Short -> "${if (task.reread) "다시 읽기" else "한 편 읽기"}  /  독해 ${minutesLeft}분 남음"
        TaskKind.Reading -> if (task.reread) "다시 읽기" else "${task.remaining}문제"
    }
}

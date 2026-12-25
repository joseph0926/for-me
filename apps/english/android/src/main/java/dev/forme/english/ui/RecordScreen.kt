package dev.forme.english.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.forme.english.BuildConfig
import dev.forme.english.study.GOAL_MINUTES
import dev.forme.english.study.RecallPeriod
import dev.forme.english.study.RecordSummary
import dev.forme.english.study.WEEK_GOAL_MINUTES
import java.time.DayOfWeek
import java.time.LocalDate

// 기록. 완성작 "밑줄" screens/Record.tsx를 옮긴다(r4 통계의 목표 원, r6 전체 진행의 큰 숫자와 연속 달력).
// 숫자는 study/RecordSummary.kt가 실제 학습 기록으로 계산한다.

private val ChartHeight = 112.dp
private val weekdayNames = listOf("일", "월", "화", "수", "목", "금", "토")

private fun weekdayIndex(day: DayOfWeek) = day.value % 7

@Composable
fun RecordScreen(summary: RecordSummary, today: LocalDate, modifier: Modifier = Modifier, footer: @Composable () -> Unit = {}) {
    val colors = EnglishTheme.colors
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.surface)
            .verticalScroll(rememberScrollState())
            .padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 32.dp),
    ) {
        Text("기록", style = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em))

        // r4 통계 화면처럼 맨 위에 목표 원 하나로 이번 주가 어땠는지 먼저 보여 준다
        Row(Modifier.padding(top = 20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            GoalRing(summary.weekRatio)
            Column {
                Text("이번 주 공부한 시간", style = TextStyle(fontSize = 14.sp, color = colors.muted))
                Text(
                    buildAnnotatedString {
                        withStyle(SpanStyle(fontSize = 36.sp, fontWeight = FontWeight.Bold, color = colors.ink, letterSpacing = (-0.02).em, fontFeatureSettings = TABULAR_NUMBERS)) {
                            append(summary.weekMinutes.toString())
                        }
                        append("분")
                    },
                    modifier = Modifier.padding(top = 2.dp),
                    style = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Medium, color = colors.muted),
                )
                Text(
                    buildAnnotatedString {
                        append("목표 ${WEEK_GOAL_MINUTES}분 중 ")
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = colors.ink, fontFeatureSettings = TABULAR_NUMBERS)) { append("${summary.weekPercent}%") }
                    },
                    modifier = Modifier.padding(top = 6.dp),
                    style = TextStyle(fontSize = 14.sp, color = colors.muted),
                )
            }
        }

        // 핵심 숫자 셋은 상자 없이 세로 선으로만 나눈다(r6 전체 진행의 큰 숫자)
        Row(Modifier.padding(top = 32.dp).fillMaxWidth().height(IntrinsicSize.Min)) {
            Stat("연속", summary.streakDays, "일", Modifier.weight(1f), first = true)
            VerticalLine()
            Stat("복습한 단어", summary.weekReviewed, "개", Modifier.weight(1f))
            VerticalLine()
            Stat("읽은 지문", summary.weekPassages, "개", Modifier.weight(1f))
        }

        SectionHeader("다음 날 기억한 단어", buildAnnotatedString { append("보기 없이 뜻 쓰기") })
        RecallPeriodRow("최근 7일", summary.recallWeek)
        RecallPeriodRow("직전 7일", summary.previousRecallWeek)
        Text("처음 연습한 다음 날, 새 예문에서 쓴 첫 답을 직접 채점한 결과예요.",
            modifier = Modifier.padding(top = 8.dp), style = TextStyle(fontSize = 14.sp, color = colors.muted))

        SectionHeader("전날 틀린 단어", buildAnnotatedString { append("다음 날 첫 답과 단어 학습 시간") })
        val days = summary.recovery.filter { it.missed > 0 }
        if (days.isEmpty()) Text("전날 첫 복습에서 틀린 단어가 생기면 여기에 표시해요.")
        days.forEach { day ->
            Text("${day.date.monthValue}월 ${day.date.dayOfMonth}일   전날 오답 ${day.missed}개 중 ${day.checked}개 채점, ${day.recalled}개 맞힘",
                modifier = Modifier.padding(top = 8.dp))
            Text("이날 단어 학습 ${day.wordSeconds / 60}분 ${day.wordSeconds % 60}초",
                style = TextStyle(fontSize = 14.sp, color = colors.muted))
        }

        SectionHeader("하루 공부한 시간", buildAnnotatedString {
            append("목표 ${GOAL_MINUTES}분을 채운 날 ")
            withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = colors.ink, fontFeatureSettings = TABULAR_NUMBERS)) { append(summary.goalDays.toString()) }
            append("일")
        })
        WeekBars(summary, today)

        SectionHeader("단어 기억", buildAnnotatedString {
            append("모두 ")
            withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = colors.ink, fontFeatureSettings = TABULAR_NUMBERS)) { append(summary.memory.total.toString()) }
            append("개")
        })
        MemoryBar(summary)

        SectionHeader("${summary.month.monthValue}월", buildAnnotatedString {
            append("지금까지 공부한 날 ")
            withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = colors.ink, fontFeatureSettings = TABULAR_NUMBERS)) { append(summary.totalStudiedDays.toString()) }
            append("일")
        })
        MonthCalendar(summary, today)
        footer()
        Text(
            "버전 ${BuildConfig.VERSION_NAME}",
            modifier = Modifier.padding(top = 24.dp),
            style = TextStyle(fontSize = 13.sp, color = colors.muted),
        )
    }
}

@Composable
private fun RecallPeriodRow(label: String, period: RecallPeriod) {
    val result = period.percent?.let { "${period.recalled}/${period.rated}개 ($it%)" } ?: "채점한 답 없음"
    Text("$label   $result", modifier = Modifier.padding(top = 12.dp), style = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Medium))
    if (period.due > 0) {
        val unseen = period.due - period.rated - period.unrated
        Text("예정 ${period.due}개   미응답 ${unseen}개   미채점 ${period.unrated}개",
            style = TextStyle(fontSize = 13.sp, color = EnglishTheme.colors.muted))
    }
}

@Composable
private fun VerticalLine() {
    Box(Modifier.width(1.dp).fillMaxHeight().background(EnglishTheme.colors.line))
}

@Composable
private fun Stat(label: String, value: Int, unit: String, modifier: Modifier, first: Boolean = false) {
    val colors = EnglishTheme.colors
    Column(modifier.padding(start = if (first) 0.dp else 12.dp, end = 12.dp)) {
        Text(label, style = TextStyle(fontSize = 13.sp, color = colors.muted))
        Text(
            buildAnnotatedString {
                withStyle(SpanStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, color = colors.ink, letterSpacing = (-0.02).em, fontFeatureSettings = TABULAR_NUMBERS)) {
                    append(value.toString())
                }
                append(unit)
            },
            modifier = Modifier.padding(top = 4.dp),
            style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Medium, color = colors.muted),
        )
    }
}

@Composable
private fun SectionHeader(title: String, detail: androidx.compose.ui.text.AnnotatedString) {
    val colors = EnglishTheme.colors
    Row(Modifier.padding(top = 40.dp).fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
        Text(title, modifier = Modifier.weight(1f), style = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em))
        Text(detail, style = TextStyle(fontSize = 13.sp, color = colors.muted))
    }
}

/** 이번 주 목표 원. 화면에 들어올 때 0에서부터 그려진다(장식). */
@Composable
private fun GoalRing(ratio: Float) {
    val colors = EnglishTheme.colors
    val drawn = remember { Animatable(0f) }
    LaunchedEffect(ratio) { drawn.animateTo(ratio, tween(Motion.DRAW_MS, easing = Motion.Settle)) }
    Canvas(Modifier.size(104.dp)) {
        val stroke = 10.dp.toPx()
        val radius = 44.dp.toPx()
        val topLeft = Offset(center.x - radius, center.y - radius)
        drawCircle(colors.line, radius, style = Stroke(stroke))
        if (drawn.value > 0f) {
            drawArc(colors.accent, -90f, 360f * drawn.value, false, topLeft, Size(radius * 2, radius * 2), style = Stroke(stroke, cap = StrokeCap.Round))
        }
    }
}

/** 하루 공부한 시간 막대. 목표를 채운 날은 진하게, 못 채운 날은 옅게, 오늘은 먹색이다. 분 숫자는 요일 아래에 둔다. */
@Composable
private fun WeekBars(summary: RecordSummary, today: LocalDate) {
    val colors = EnglishTheme.colors
    val maxMinutes = maxOf(summary.week.maxOf { it.minutes }, GOAL_MINUTES)
    val grow = remember { Animatable(0f) }
    LaunchedEffect(Unit) { grow.animateTo(1f, tween(Motion.DRAW_MS, delayMillis = 100, easing = Motion.Settle)) }
    val muted = colors.muted
    Box(
        Modifier
            .padding(top = 20.dp)
            .fillMaxWidth()
            .height(ChartHeight)
            .semantics { contentDescription = summary.week.joinToString { "${it.date.dayOfMonth}일 ${it.minutes}분" } }
            .drawBehind {
                // 하루 목표 점선
                val y = size.height - size.height * GOAL_MINUTES / maxMinutes
                drawLine(muted.copy(alpha = 0.6f), Offset(0f, y), Offset(size.width, y), 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 4.dp.toPx())))
            },
    ) {
        Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Bottom) {
            summary.week.forEach { day ->
                val isToday = day.date == today
                val color = when {
                    isToday -> colors.ink
                    day.reachedGoal -> colors.ink.copy(alpha = 0.42f)
                    else -> colors.ink.copy(alpha = 0.14f)
                }
                val height = maxOf(ChartHeight * day.minutes / maxMinutes, 4.dp)
                Box(
                    Modifier
                        .weight(1f)
                        .height(height)
                        .graphicsLayer {
                            scaleY = grow.value
                            transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0.5f, 1f)
                        }
                        .clip(RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp))
                        .background(color),
                )
            }
        }
    }
    Row(Modifier.padding(top = 8.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        summary.week.forEach { day ->
            val isToday = day.date == today
            val style = TextStyle(
                fontSize = 12.sp,
                fontWeight = if (isToday) FontWeight.Bold else FontWeight.Normal,
                color = if (isToday) colors.ink else colors.muted,
                textAlign = TextAlign.Center,
                fontFeatureSettings = TABULAR_NUMBERS,
            )
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(if (isToday) "오늘" else weekdayNames[weekdayIndex(day.date.dayOfWeek)], style = style)
                Text("${day.minutes}분", style = style)
            }
        }
    }
}

/** 단어 기억 단계. 상태색이나 강조색이 아니라 먹색 농도로 나눈다. */
@Composable
private fun MemoryBar(summary: RecordSummary) {
    val colors = EnglishTheme.colors
    val memory = summary.memory
    val parts = listOf(
        Triple("익히는 중", memory.learning, colors.line),
        Triple("1주 넘게 기억", memory.lasting, colors.muted),
        Triple("졸업", memory.graduated, colors.ink),
    )
    Row(
        Modifier
            .padding(top = 16.dp)
            .fillMaxWidth()
            .height(12.dp)
            .clip(RoundedCornerShape(percent = 50))
            .background(if (memory.total == 0) colors.backdrop else Color.Transparent),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        parts.filter { it.second > 0 }.forEach { (_, count, color) ->
            Box(Modifier.weight(count.toFloat()).fillMaxHeight().background(color))
        }
    }
    Row(Modifier.padding(top = 16.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        parts.forEach { (label, count, color) ->
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(8.dp).background(color, RoundedCornerShape(2.dp)))
                    Text(label, style = TextStyle(fontSize = 13.sp, color = colors.muted))
                }
                Text(count.toString(), style = TextStyle(fontSize = 22.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = TABULAR_NUMBERS))
            }
        }
    }
}

/**
 * r6의 연속 달력처럼 이어서 공부한 날을 형광펜 한 줄로 잇는다. 한 주 줄 안에서 앞뒤 날도 공부했으면 그쪽 끝을 둥글리지 않아 띠가 이어진다.
 * 오늘은 먹색 테두리다.
 */
@Composable
private fun MonthCalendar(summary: RecordSummary, today: LocalDate) {
    val colors = EnglishTheme.colors
    val first = summary.month.atDay(1)
    val blanks = weekdayIndex(first.dayOfWeek)
    val days: List<LocalDate?> = List(blanks) { null } + (1..summary.month.lengthOfMonth()).map { summary.month.atDay(it) }
    val studied = summary.studiedThisMonth

    Row(Modifier.padding(top = 16.dp).fillMaxWidth()) {
        weekdayNames.forEach { Text(it, modifier = Modifier.weight(1f), style = TextStyle(fontSize = 12.sp, color = colors.muted, textAlign = TextAlign.Center)) }
    }
    days.chunked(7).forEach { week ->
        Row(Modifier.padding(top = 6.dp).fillMaxWidth()) {
            (0 until 7).forEach { column ->
                val date = week.getOrNull(column)
                Box(Modifier.weight(1f).height(36.dp), contentAlignment = Alignment.Center) {
                    if (date != null) {
                        val isStudied = date in studied
                        if (isStudied) {
                            val joinsPrevious = column > 0 && week.getOrNull(column - 1)?.let { it in studied } == true
                            val joinsNext = column < 6 && week.getOrNull(column + 1)?.let { it in studied } == true
                            val shape = RoundedCornerShape(
                                topStart = if (joinsPrevious) 0.dp else 16.dp,
                                bottomStart = if (joinsPrevious) 0.dp else 16.dp,
                                topEnd = if (joinsNext) 0.dp else 16.dp,
                                bottomEnd = if (joinsNext) 0.dp else 16.dp,
                            )
                            Box(
                                Modifier
                                    .fillMaxSize()
                                    .padding(top = 3.dp, bottom = 3.dp, start = if (joinsPrevious) 0.dp else 3.dp, end = if (joinsNext) 0.dp else 3.dp)
                                    .background(colors.mark, shape),
                            )
                        }
                        val ring = if (date == today) Modifier.drawBehind { drawCircle(colors.ink, style = Stroke(2.dp.toPx())) } else Modifier
                        Box(Modifier.size(32.dp).clip(CircleShape).then(ring), contentAlignment = Alignment.Center) {
                            Text(
                                date.dayOfMonth.toString(),
                                style = TextStyle(
                                    fontSize = 13.sp,
                                    fontWeight = if (isStudied) FontWeight.Bold else FontWeight.Normal,
                                    color = if (isStudied) colors.ink else colors.muted,
                                    fontFeatureSettings = TABULAR_NUMBERS,
                                ),
                            )
                        }
                    }
                }
            }
        }
    }
    Spacer(Modifier.height(4.dp))
}

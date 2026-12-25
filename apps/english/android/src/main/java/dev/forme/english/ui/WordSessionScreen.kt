package dev.forme.english.ui

import dev.forme.english.study.RecoveryDay
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.forme.english.speech.Speech
import dev.forme.english.study.Grade
import dev.forme.english.study.ItemKind
import dev.forme.english.study.MAX_RETRIES
import dev.forme.english.study.Phase
import dev.forme.english.study.QuizFormat
import dev.forme.english.study.SessionMode
import dev.forme.english.study.WordSession
import java.time.LocalDate

// 단어 복습과 새 단어 익히기. 완성작 "밑줄" screens/WordSession.tsx의 화면을 옮긴다(r1 문제 화면의 틀, r2 단어 복습 카드).

// 틀린 단어를 같은 날 다시 묻는다는 안내. 배열 문제는 틀린 문장을 그대로 다시 낸다.
private const val RETRY_NOTICE = "끝에 다른 문장으로 한 번 더 나와요"

// 힌트를 보고 맞히면 간격을 올리지 않는다. 맞았다는 띠에 그 이유를 함께 적는다.
private const val HINTED_NOTICE = "힌트를 봐서 복습 간격은 그대로예요"

class WordSessionActions(
    val onHint: () -> Unit,
    val onOpenChoices: () -> Unit,
    val onAnswer: (String) -> Unit,
    val onSubmitMeaning: (String) -> Unit,
    val onNext: () -> Unit,
    val onFinish: () -> Unit,
    val practiceLabel: String?,
    val onPractice: (() -> Unit)?,
    val onClose: () -> Unit,
)

@Composable
fun WordSessionScreen(session: WordSession, speech: Speech, actions: WordSessionActions, recovery: RecoveryDay?) {
    if (session.finished) {
        BackHandler(onBack = actions.onFinish)
        SessionSummary(session, actions, recovery)
        return
    }
    val colors = EnglishTheme.colors
    var confirmingClose by rememberSaveable { mutableStateOf(false) }
    // 아직 아무것도 답하지 않았으면 잃을 것이 없으니 묻지 않고 닫는다
    val requestClose = { if (session.started) confirmingClose = true else actions.onClose() }
    BackHandler(enabled = !confirmingClose, onBack = requestClose)
    val slideDistance = rememberSlideDistance()
    // 쓰기와 배열의 입력은 문제마다 새로 시작한다. 아래 버튼(확인)과 문제 화면이 함께 읽는다.
    var spelling by rememberSaveable(session.position) { mutableStateOf("") }
    var placed by rememberSaveable(session.position) { mutableStateOf(listOf<Int>()) }
    val submit: () -> Unit = {
        val item = session.item
        when (item.format) {
            QuizFormat.Choice -> Unit
            QuizFormat.WordMeaning, QuizFormat.Meaning -> if (spelling.isNotBlank()) actions.onSubmitMeaning(spelling.trim())
            QuizFormat.Spell -> if (spelling.isNotBlank()) actions.onAnswer(spelling)
            QuizFormat.Place, QuizFormat.Arrange -> {
                val tiles = item.arrangeTiles
                if (placed.size == tiles.size) actions.onAnswer(placed.joinToString(" ") { tiles[it] })
            }
        }
    }
    val input = QuizInput(spelling, { spelling = it }, placed, { placed = it }, submit)

    SheetHost(
        open = confirmingClose,
        onDismiss = { confirmingClose = false },
        sheet = {
            CloseConfirmSheet(
                title = if (session.mode != SessionMode.Learn) "복습을 그만할까요?" else "새 단어 익히기를 그만할까요?",
                detail = closeDetail(session),
                onStay = { confirmingClose = false },
                onLeave = actions.onClose,
            )
        },
    ) {
        Box(Modifier.fillMaxSize().background(colors.surface).statusBarsPadding()) {
            Column(Modifier.fillMaxSize()) {
                SessionTop(session.progressDone, session.progressTotal, session.retryLabel, requestClose)
                AnimatedContent(
                    targetState = session.position,
                    modifier = Modifier.weight(1f),
                    transitionSpec = {
                        // 다음 문제는 오른쪽에서 들어오고 이전 문제는 왼쪽으로 밀려난다(완성작 slide, 24dp)
                        (slideInHorizontally(tween(Motion.SLIDE_MS, easing = Motion.Settle)) { slideDistance } + fadeIn(tween(Motion.SLIDE_MS)))
                            .togetherWith(slideOutHorizontally(tween(Motion.SLIDE_MS, easing = Motion.Settle)) { -slideDistance } + fadeOut(tween(Motion.SLIDE_MS)))
                    },
                    label = "question",
                ) { position ->
                    val item = session.queue[position]
                    // 지난 문제가 밀려나는 동안에도 그 문제의 상태 그대로 그린다
                    val shown = if (position == session.position) session else session.copy(position = position, phase = Phase.Answered)
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = if (shown.phase == Phase.Answered) 260.dp else 24.dp),
                    ) {
                        when {
                            item.kind == ItemKind.Explain -> ExplainCard(shown, speech)
                            item.format == QuizFormat.Spell -> SpellQuiz(shown, speech, input)
                            item.format.asksForMeaning -> MeaningQuiz(shown, input)
                            item.format in listOf(QuizFormat.Place, QuizFormat.Arrange) -> ArrangeQuiz(shown, speech, input)
                            else -> QuizCard(shown, speech, actions.onAnswer)
                        }
                    }
                }
                if (session.saveFailed) Text("답을 저장하지 못했어요. 저장 공간을 확인하고 다시 눌러 주세요.", Modifier.padding(horizontal = 20.dp))
                BottomActions(session, input, actions)
            }
            ResultBand(
                kind = if (session.phase == Phase.Answered) (if (session.correct) ResultKind.Right else ResultKind.Wrong) else null,
                title = if (session.correct) "맞았어요" else "틀렸어요",
                onContinue = actions.onNext,
                modifier = Modifier.align(Alignment.BottomCenter),
            ) {
                BandDetail(session)
            }
        }
    }
}

@Composable
private fun BottomActions(session: WordSession, input: QuizInput, actions: WordSessionActions) {
    val item = session.item
    Box(Modifier.navigationBarsPadding().imePadding()) {
        when {
            item.kind == ItemKind.Explain -> PrimaryButton(
                "뜻 가리고 떠올리기",
                actions.onNext,
                Modifier
                    .fillMaxWidth()
                    .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 20.dp),
            )
            session.phase == Phase.CheckMeaning -> Row(
                Modifier.fillMaxWidth().padding(16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SecondaryButton("뜻이 달랐어요", { actions.onAnswer(Grade.Fail.code) }, Modifier.weight(1f))
                PrimaryButton("뜻이 맞았어요", { actions.onAnswer(Grade.Pass.code) }, Modifier.weight(1f))
            }
            session.phase == Phase.Recall -> Row(
                modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 20.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (item.format.asksForMeaning) {
                    SecondaryButton("모르겠어요", { actions.onSubmitMeaning("") }, Modifier.weight(1f))
                } else {
                    SecondaryButton("힌트", actions.onHint, Modifier.width(96.dp), enabled = !session.hintShown)
                }
                when (item.format) {
                    QuizFormat.Choice -> PrimaryButton("뜻 고르기", actions.onOpenChoices, Modifier.weight(1f))
                    QuizFormat.WordMeaning, QuizFormat.Meaning -> PrimaryButton("뜻 확인", input.onSubmit, Modifier.weight(1f), enabled = input.spelling.isNotBlank())
                    QuizFormat.Spell -> PrimaryButton("확인", input.onSubmit, Modifier.weight(1f), enabled = input.spelling.isNotBlank())
                    QuizFormat.Place, QuizFormat.Arrange ->
                        PrimaryButton("확인", input.onSubmit, Modifier.weight(1f), enabled = input.placed.size == item.arrangeTiles.size)
                }
            }
        }
    }
}

/** 새 단어 설명. 상자 없이 글자 크기와 여백으로 단어, 발음, 뜻, 예문을 나눈다(r9 사전 카드). */
@Composable
private fun ExplainCard(session: WordSession, speech: Speech) {
    val colors = EnglishTheme.colors
    val item = session.item
    Text("새 단어", style = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, color = colors.muted))
    Row(modifier = Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(item.word.word, style = TextStyle(fontSize = 40.sp, lineHeight = 44.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em))
        SpeakButton(item.word.word, "${item.word.word} 듣기", speech)
    }
    Text(item.word.pron, modifier = Modifier.padding(top = 8.dp), style = TextStyle(fontSize = 15.sp, color = colors.muted))
    Text(item.word.meaning, modifier = Modifier.padding(top = 24.dp), style = TextStyle(fontSize = 22.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em))
    MarkedSentence(item.sentence.en, TextStyle(fontSize = 19.sp, lineHeight = 30.sp), Modifier.padding(top = 32.dp))
    Text(item.sentence.ko, modifier = Modifier.padding(top = 8.dp), style = TextStyle(fontSize = 15.sp, lineHeight = 23.sp, color = colors.muted))
}

@Composable
private fun QuizCard(session: WordSession, speech: Speech, onAnswer: (String) -> Unit) {
    val colors = EnglishTheme.colors
    val item = session.item
    Text("표시한 단어의 뜻은?", style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold, color = colors.muted))
    // 상자 없이 문장을 크게 바탕 위에 둔다. 목표 단어에는 형광펜이 그어진다
    MarkedSentence(
        item.sentence.en,
        TextStyle(fontSize = 24.sp, lineHeight = 36.sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.01).em),
        Modifier.padding(top = 12.dp),
    )
    Row(modifier = Modifier.padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SpeakButton(item.sentence.en, "문장 듣기", speech)
        // r2처럼 답을 낸 뒤 문장에 붙는 다음 복습 배지
        val nextReview = session.nextReview
        AnimatedVisibility(nextReview != null, enter = fadeIn(tween(Motion.BAND_MS)) + slideInHorizontally(tween(Motion.BAND_MS, easing = Motion.Settle)) { -it / 4 }) {
            NextReviewBadge(nextReview.orEmpty())
        }
    }
    AnimatedVisibility(session.hintShown, enter = fadeIn(tween(Motion.RISE_MS)) + slideInVertically(tween(Motion.RISE_MS, easing = Motion.Settle)) { it / 6 }) {
        // 다른 예문은 상자 대신 왼쪽 선 하나로 본문과 구분한다
        val line = colors.line
        Column(
            Modifier
                .padding(top = 20.dp)
                .fillMaxWidth()
                .drawBehind { drawLine(line, Offset(1.5.dp.toPx(), 0f), Offset(1.5.dp.toPx(), size.height), 3.dp.toPx()) }
                .padding(start = 16.dp),
        ) {
            Text("다른 예문", style = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Bold, color = colors.muted))
            MarkedSentence(item.hintSentence.en, TextStyle(fontSize = 17.sp, lineHeight = 27.sp), Modifier.padding(top = 4.dp))
        }
    }
    if (session.phase != Phase.Recall) {
        Column(Modifier.padding(top = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            session.choices.forEachIndexed { index, choice ->
                val state = when {
                    session.phase == Phase.Answered && choice == item.word.meaning -> ChoiceState.Answer
                    session.phase == Phase.Answered && choice == session.picked -> ChoiceState.Wrong
                    else -> ChoiceState.Idle
                }
                ChoiceRow(index, choice, state, enabled = session.phase == Phase.Choose) { onAnswer(choice) }
            }
        }
    }
}

@Composable
private fun BandDetail(session: WordSession) {
    val item = session.item
    if (item.kind != ItemKind.Quiz) return
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(item.word.word) }
            append(" ")
            append(item.word.meaning)
        },
        style = TextStyle(fontSize = 15.sp, lineHeight = 24.sp, color = EnglishTheme.colors.ink),
    )
    val correct = session.correct
    // 쓰기는 예문 속 형태를 정답으로 알려 준다. 원형으로 써도 맞힌 것으로 봤다면 그 사실도 알린다.
    if (item.format == QuizFormat.Spell && (!correct || session.picked?.trim()?.lowercase() != item.target.lowercase())) {
        BandText("이 문장에서는 ${item.target}")
    }
    if (item.format == QuizFormat.Arrange && !correct && item.retries < MAX_RETRIES) {
        BandText("끝에 이 문장을 다시 배열해요", muted = true)
        return
    }
    if (session.mode == SessionMode.Learn) {
        if (item.counted && item.format == QuizFormat.Meaning) {
            val message = when {
                correct -> "새 문장에서 뜻을 떠올렸어요."
                item.retries == 0 -> "뜻을 고르는 연습 뒤, 다른 문제를 풀고 다시 떠올려 봐요."
                else -> "다시 볼 단어에 남겨요. 내일 새 문장에서 다시 만나요."
            }
            BandText(message, muted = true)
        }
        if (!correct) item.word.note?.let { NoteBox(it) }
        return
    }
    if (session.repeatedError) {
        val response = session.meaningAttempt.orEmpty().trim()
        val detail = if (item.word.id == "explicit" && response in setOf("엄격한", "엄격하다")) {
            "an explicit rule은 내용을 분명히 밝힌 규칙이고, a strict rule은 엄격한 규칙이에요."
        } else {
            val example = item.hintSentence
            "지난번에도 ‘${response}’로 답했어요. ${item.word.word}은 ‘${item.word.meaning}’이라는 뜻이에요. " +
                (item.word.note ?: "${example.en.replace("[[", "").replace("]]", "")} — ${example.ko}")
        }
        NoteBox(detail)
    }
    if (session.mode == SessionMode.Retry) {
        BandText("첫 복습에서 정한 다음 날짜는 그대로예요.", muted = true)
        return
    }
    if (!item.counted) {
        val again = !correct && item.retries < MAX_RETRIES
        BandText(if (again) RETRY_NOTICE else "첫 답으로 정한 복습 날짜를 유지해요", muted = true)
        return
    }
    if (!correct && !session.repeatedError) item.word.note?.let { NoteBox(it) }
    if (!correct) BandText(RETRY_NOTICE, muted = true)
    if (correct && session.hintShown) BandText(HINTED_NOTICE, muted = true)
}

private fun closeDetail(session: WordSession): String {
    if (session.mode == SessionMode.Learn) return "제출한 답은 남아요. 지금 그만하면 이번 단어의 다음 복습 날짜는 정해지지 않아요."
    val answered = session.results.size
    val retry = if (session.pendingRetries > 0) " 남은 추가 연습은 여기서 마쳐요." else ""
    return "답한 단어 ${answered}개는 저장됐어요. 남은 단어는 홈에 그대로 남아요.$retry"
}

/** 학습 도중 닫기를 누르면 무엇이 남고 사라지는지 알리고 한 번 더 묻는다. */
@Composable
fun CloseConfirmSheet(title: String, detail: String, onStay: () -> Unit, onLeave: () -> Unit) {
    val colors = EnglishTheme.colors
    Text(title, style = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em))
    Text(detail, modifier = Modifier.padding(top = 8.dp), style = TextStyle(fontSize = 15.sp, lineHeight = 24.sp, color = colors.muted))
    Column(Modifier.padding(top = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        PrimaryButton("이어서 하기", onStay, Modifier.fillMaxWidth())
        SecondaryButton("그만하기", onLeave, Modifier.fillMaxWidth())
    }
}

@Composable
private fun SessionSummary(session: WordSession, actions: WordSessionActions, recovery: RecoveryDay?) {
    val colors = EnglishTheme.colors
    val review = session.mode != SessionMode.Learn
    Column(
        Modifier
            .fillMaxSize()
            .background(colors.surface)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(start = 20.dp, end = 20.dp, top = 40.dp, bottom = 20.dp),
    ) {
        Text(if (review) "복습을 마쳤어요" else "오늘의 단어 연습 결과", style = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em))
        Text(
            if (session.mode == SessionMode.Retry) {
                buildAnnotatedString { append("힌트 없이 맞힌 단어 ${session.recalledWordIds.size}개 / ${session.words.size}개") }
            } else if (review) {
                buildAnnotatedString {
                    append("처음 답에서 ")
                    withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = colors.ink, fontFeatureSettings = TABULAR_NUMBERS)) {
                        append("${session.words.size}개 중 ${session.firstTryRight}개")
                    }
                    append("를 맞혔어요.")
                }
            } else {
                val tomorrow = LocalDate.now().plusDays(1)
                buildAnnotatedString {
                    val recalled = session.recalledWordIds.size
                    append("혼자 떠올린 단어 ${recalled}개 / 다시 볼 단어 ${session.words.size - recalled}개\n")
                    append("첫 복습은 내일(${tomorrow.monthValue}월 ${tomorrow.dayOfMonth}일)이에요.") }
            },
            modifier = Modifier.padding(top = 8.dp),
            style = TextStyle(fontSize = 16.sp, lineHeight = 24.sp, color = colors.muted),
        )
        Column(
            Modifier
                .padding(top = 24.dp)
                .weight(1f)
                .verticalScroll(rememberScrollState()),
        ) {
            HorizontalDivider(color = colors.line)
            if (review && recovery != null && recovery.checked > 0) {
                Text(
                    "어제 틀린 ${recovery.missed}개 중 오늘 ${recovery.checked}개를 채점했고, " +
                        "${recovery.recalled}개는 첫 답에 맞혔어요.",
                    modifier = Modifier.fillMaxWidth().background(colors.note).padding(14.dp),
                    style = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.Medium, lineHeight = 24.sp, color = colors.ink),
                )
            }
            session.words.forEach { word ->
                val first = session.results[word.id]?.firstOrNull()
                val label = if (session.mode == SessionMode.Review) session.reviewOutcome(word.id) else if (word.id in session.recalledWordIds) "혼자 떠올림" else "다시 볼 단어"
                Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(word.word, modifier = Modifier.weight(1f), style = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.Bold))
                    Text(
                        label,
                        style = TextStyle(
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (review && first == Grade.Fail) colors.wrong else colors.muted,
                            fontFeatureSettings = TABULAR_NUMBERS,
                        ),
                    )
                }
                HorizontalDivider(color = colors.line)
            }
        }
        if (review && actions.onPractice != null && actions.practiceLabel != null) {
            SecondaryButton(actions.practiceLabel, actions.onPractice, Modifier.fillMaxWidth().padding(top = 12.dp))
        }
        PrimaryButton("확인", actions.onFinish, Modifier.fillMaxWidth().padding(top = 16.dp))
    }
}

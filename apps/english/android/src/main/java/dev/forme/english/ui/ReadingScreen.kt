package dev.forme.english.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.forme.english.pack.Passage
import dev.forme.english.pack.QuestionKind
import dev.forme.english.pack.tokenRanges
import dev.forme.english.pack.wordCount
import dev.forme.english.speech.Speech
import dev.forme.english.study.ReadingPhase
import dev.forme.english.study.ReadingRun

// 오늘의 지문. 완성작 "밑줄" screens/ReadingSession.tsx를 옮긴다(r4 독해: 낱말을 누르면 아래 시트로 뜻, 소리, 단어장 넣기).

private val PassageTitleStyle = TextStyle(fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em)
private val PassageBodyStyle = TextStyle(fontSize = 17.sp, lineHeight = 27.sp)

class ReadingActions(
    val onStartQuestions: () -> Unit,
    val onChoose: (Int) -> Unit,
    val onNext: () -> Unit,
    val onFinish: () -> Unit,
    val onClose: () -> Unit,
    val onSetInWordbook: (wordId: String, add: Boolean) -> Unit,
)

/** wordbook은 단어장에 있는 단어 id, started는 이미 익히기를 시작한 단어 id다. */
@Composable
fun ReadingScreen(
    run: ReadingRun,
    short: Boolean,
    added: List<String>,
    wordbook: Set<String>,
    started: Set<String>,
    wordNames: Map<String, String>,
    speech: Speech,
    actions: ReadingActions,
) {
    when (val phase = run.phase) {
        ReadingPhase.Read -> ReadPhase(run.passage, wordbook, started, speech, actions)
        is ReadingPhase.Question -> QuestionPhase(run, phase, short, actions)
        ReadingPhase.Summary -> {
            BackHandler(onBack = actions.onFinish)
            ReadingSummary(run, short, added.map { wordNames[it] ?: it }, actions.onFinish)
        }
    }
}

@Composable
private fun ReadPhase(passage: Passage, wordbook: Set<String>, started: Set<String>, speech: Speech, actions: ReadingActions) {
    val colors = EnglishTheme.colors
    var openToken by rememberSaveable(passage.id) { mutableStateOf<String?>(null) }
    BackHandler(enabled = openToken == null, onBack = actions.onClose)
    val gloss = openToken?.let { passage.glossary[it] }
    // 시트가 내려가는 동안에도 마지막 낱말을 보여 준다
    var shownToken by remember { mutableStateOf<String?>(null) }
    if (openToken != null) shownToken = openToken

    SheetHost(
        open = gloss != null,
        onDismiss = { openToken = null },
        sheet = { shownToken?.let { token -> passage.glossary[token]?.let { WordSheet(token, it, wordbook, started, speech, actions) { openToken = null } } } },
    ) {
        Column(Modifier.fillMaxSize().background(colors.surface).statusBarsPadding()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 10.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                IconAction(EnglishIcons.Close, "닫기", actions.onClose, iconSize = 24, tint = colors.muted)
                Text(
                    "${passage.topic}  ${wordCount(passage.text)}단어",
                    modifier = Modifier.weight(1f),
                    style = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, color = colors.muted, fontFeatureSettings = TABULAR_NUMBERS),
                )
                SpeakButton(passage.text, "지문 듣기", speech)
            }
            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 24.dp),
            ) {
                Text(passage.title, style = PassageTitleStyle)
                // 본문의 모든 낱말에 뜻이 있어 낱말마다 표시하지 않고, 누를 수 있다는 사실만 한 줄로 알린다
                Text("모르는 낱말을 누르면 뜻을 볼 수 있어요", modifier = Modifier.padding(top = 8.dp), style = TextStyle(fontSize = 14.sp, color = colors.muted))
                PassageText(passage, wordbook, openToken, onTap = { openToken = it }, modifier = Modifier.padding(top = 16.dp))
            }
            PrimaryButton(
                "다 읽었어요",
                actions.onStartQuestions,
                Modifier
                    .navigationBarsPadding()
                    .fillMaxWidth()
                    .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 20.dp),
            )
        }
    }
}

/**
 * 본문. 낱말마다 누를 수 있고, 단어장에 넣은 단어는 형광 칠로 남기며, 뜻을 보고 있는 낱말은 노란 테로 가리킨다(r4).
 * 같은 단어의 다른 형태(attach, attached)도 같은 단어 id면 함께 칠한다.
 */
@Composable
private fun PassageText(passage: Passage, wordbook: Set<String>, openToken: String?, onTap: (String) -> Unit, modifier: Modifier = Modifier) {
    val colors = EnglishTheme.colors
    val ranges = remember(passage.id) { tokenRanges(passage.text) }
    // 낱말은 링크처럼 꾸미지 않고 본문 그대로 두며, 누르는 동안만 옅은 면을 깐다(완성작 active:bg-backdrop)
    val linkStyles = TextLinkStyles(
        style = SpanStyle(color = colors.ink, textDecoration = TextDecoration.None),
        pressedStyle = SpanStyle(color = colors.ink, background = colors.backdrop, textDecoration = TextDecoration.None),
    )
    val text = buildAnnotatedString {
        var cursor = 0
        ranges.forEach { (range, token) ->
            append(passage.text.substring(cursor, range.first))
            val inWordbook = passage.glossary[token]?.word?.let { it in wordbook } ?: false
            withLink(LinkAnnotation.Clickable(token, linkStyles) { onTap(token) }) {
                if (inWordbook) {
                    withStyle(SpanStyle(background = colors.mark)) { append(passage.text.substring(range)) }
                } else {
                    append(passage.text.substring(range))
                }
            }
            cursor = range.last + 1
        }
        append(passage.text.substring(cursor))
    }
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
    val accent = colors.accent
    Text(
        text,
        modifier = modifier.drawBehind {
            val result = layout ?: return@drawBehind
            val open = openToken ?: return@drawBehind
            ranges.filter { it.second == open }.forEach { (range, _) ->
                val boxes = range.map { result.getBoundingBox(it) }
                val left = boxes.minOf { it.left } - 2.dp.toPx()
                val right = boxes.maxOf { it.right } + 2.dp.toPx()
                val top = boxes.minOf { it.top }
                val bottom = boxes.maxOf { it.bottom }
                drawRoundRect(accent, Offset(left, top), Size(right - left, bottom - top), CornerRadius(3.dp.toPx()), style = Stroke(2.dp.toPx()))
            }
        },
        style = PassageBodyStyle,
        onTextLayout = { layout = it },
    )
}

/** r4의 단어 시트: 단어와 소리 단추를 한 줄에 두고, 뜻은 테두리 없이 채운 줄에 담는다. */
@Composable
private fun WordSheet(
    token: String,
    gloss: dev.forme.english.pack.Gloss,
    wordbook: Set<String>,
    started: Set<String>,
    speech: Speech,
    actions: ReadingActions,
    onDone: () -> Unit,
) {
    val colors = EnglishTheme.colors
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
        Column(Modifier.weight(1f)) {
            Text(token, style = TextStyle(fontSize = 34.sp, lineHeight = 38.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em))
            Text(gloss.pron, modifier = Modifier.padding(top = 8.dp), style = TextStyle(fontSize = 15.sp, color = colors.muted))
        }
        SpeakButton(token, "$token 듣기", speech)
    }
    Text(
        gloss.meaning,
        modifier = Modifier
            .padding(top = 20.dp)
            .fillMaxWidth()
            .background(colors.backdrop, RoundedCornerShape(12.dp))
            .padding(horizontal = 16.dp, vertical = 14.dp),
        style = TextStyle(fontSize = 17.sp, lineHeight = 27.sp),
    )
    // 관사, 전치사 같은 기능어와 고유 이름은 단어장에 넣지 않는다(docs/pack.md)
    val wordId = gloss.word ?: return
    if (wordId !in started) {
        Text(
            "단어장에 넣은 순서대로 먼저 익혀요. 익히기를 마친 다음 날부터 복습해요.",
            modifier = Modifier.padding(top = 12.dp),
            style = TextStyle(fontSize = 14.sp, lineHeight = 21.sp, color = colors.muted),
        )
    }
    val modifier = Modifier.padding(top = 16.dp).fillMaxWidth()
    when {
        wordId in started -> SecondaryButton("이미 익히는 단어예요", {}, modifier, enabled = false)
        wordId in wordbook -> SecondaryButton("단어장에서 빼기", { actions.onSetInWordbook(wordId, false); onDone() }, modifier)
        else -> PrimaryButton("단어장에 넣기", { actions.onSetInWordbook(wordId, true); onDone() }, modifier)
    }
}

private fun kindLabel(kind: QuestionKind) = when (kind) {
    QuestionKind.Gist -> "요지"
    QuestionKind.Detail -> "세부"
    QuestionKind.Inference -> "추론"
    QuestionKind.Structure -> "문장 구조"
}

@Composable
private fun QuestionPhase(run: ReadingRun, phase: ReadingPhase.Question, short: Boolean, actions: ReadingActions) {
    val colors = EnglishTheme.colors
    var confirmingClose by rememberSaveable { mutableStateOf(false) }
    var showingPassage by rememberSaveable(run.passage.id) { mutableStateOf(false) }
    BackHandler(enabled = !confirmingClose && !showingPassage) { confirmingClose = true }
    val question = run.passage.questions[phase.index]
    val answered = phase.picked != null
    val right = phase.picked == question.answer
    val slideDistance = rememberSlideDistance()

    SheetHost(
        open = confirmingClose,
        onDismiss = { confirmingClose = false },
        // 단어장 넣기는 누를 때마다 저장되지만 문제 결과는 마칠 때 한 번에 저장된다
        sheet = {
            CloseConfirmSheet(
                title = if (short) "짧은 글을 그만할까요?" else "지문을 그만할까요?",
                detail = "지금 그만하면 푼 문제는 저장되지 않아요. 단어장에 넣은 단어는 그대로 남아요.",
                onStay = { confirmingClose = false },
                onLeave = actions.onClose,
            )
        },
    ) {
        Box(Modifier.fillMaxSize().background(colors.surface).statusBarsPadding()) {
            Column(Modifier.fillMaxSize()) {
                SessionTop(phase.index, run.passage.questions.size, null, onClose = { confirmingClose = true }) {
                    SecondaryButton("글 보기", { showingPassage = true })
                }
                AnimatedContent(
                    targetState = phase.index,
                    modifier = Modifier.weight(1f),
                    transitionSpec = {
                        (slideInHorizontally(tween(Motion.SLIDE_MS, easing = Motion.Settle)) { slideDistance } + fadeIn(tween(Motion.SLIDE_MS)))
                            .togetherWith(slideOutHorizontally(tween(Motion.SLIDE_MS, easing = Motion.Settle)) { -slideDistance } + fadeOut(tween(Motion.SLIDE_MS)))
                    },
                    label = "readingQuestion",
                ) { index ->
                    val shown = run.passage.questions[index]
                    val picked = if (index == phase.index) phase.picked else run.passage.questions[index].answer
                    Column(
                        Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = if (picked != null) 300.dp else 24.dp),
                    ) {
                        Text(kindLabel(shown.kind), style = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, color = colors.muted))
                        Text(shown.prompt, modifier = Modifier.padding(top = 4.dp), style = TextStyle(fontSize = 20.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em))
                        shown.quote?.let { quote ->
                            val line = colors.line
                            MarkedSentence(
                                quote,
                                TextStyle(fontSize = 18.sp, lineHeight = 29.sp),
                                Modifier
                                    .padding(top = 16.dp)
                                    .drawBehind { drawLine(line, Offset(1.5.dp.toPx(), 0f), Offset(1.5.dp.toPx(), size.height), 3.dp.toPx()) }
                                    .padding(start = 16.dp),
                            )
                        }
                        Column(Modifier.padding(top = 20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            shown.choices.forEachIndexed { choiceIndex, choice ->
                                val state = when {
                                    picked != null && choiceIndex == shown.answer -> ChoiceState.Answer
                                    picked != null && choiceIndex == picked -> ChoiceState.Wrong
                                    else -> ChoiceState.Idle
                                }
                                ChoiceRow(choiceIndex, choice, state, enabled = picked == null && index == phase.index) { actions.onChoose(choiceIndex) }
                            }
                        }
                    }
                }
            }
            ResultBand(
                kind = if (answered) (if (right) ResultKind.Right else ResultKind.Wrong) else null,
                title = if (right) "맞았어요" else "틀렸어요",
                onContinue = actions.onNext,
                modifier = Modifier.align(Alignment.BottomCenter),
            ) {
                BandText("“${question.evidence}”", muted = true)
                BandText(question.explain)
            }
        }
    }
    if (showingPassage) PassagePreview(run.passage, onDismiss = { showingPassage = false })
}

@Composable
private fun PassagePreview(passage: Passage, onDismiss: () -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(EnglishTheme.colors.surface).safeDrawingPadding()) {
            Column(
                Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 24.dp),
            ) {
                Text(passage.title, style = PassageTitleStyle)
                Text(passage.text, modifier = Modifier.padding(top = 16.dp), style = PassageBodyStyle)
            }
            PrimaryButton("문제로 돌아가기", onDismiss, Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp))
        }
    }
}

@Composable
private fun ReadingSummary(run: ReadingRun, short: Boolean, addedWords: List<String>, onDone: () -> Unit) {
    val colors = EnglishTheme.colors
    Column(
        Modifier
            .fillMaxSize()
            .background(colors.surface)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(start = 20.dp, end = 20.dp, top = 40.dp, bottom = 20.dp),
    ) {
        Text(if (short) "짧은 글을 마쳤어요" else "지문을 마쳤어요", style = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em))
        Column(Modifier.padding(top = 24.dp).weight(1f).verticalScroll(rememberScrollState())) {
            HorizontalDivider(color = colors.line)
            SummaryRow("맞힌 문제", "${run.score} / ${run.passage.questions.size}")
            HorizontalDivider(color = colors.line)
            SummaryRow("단어장에 넣은 단어", "${addedWords.size}개")
            HorizontalDivider(color = colors.line)
            if (addedWords.isNotEmpty()) {
                Text(addedWords.joinToString(", "), modifier = Modifier.padding(top = 12.dp, start = 4.dp), style = TextStyle(fontSize = 15.sp, lineHeight = 23.sp, color = colors.muted))
            }
        }
        PrimaryButton("확인", onDone, Modifier.fillMaxWidth().padding(top = 16.dp))
    }
}

@Composable
private fun SummaryRow(label: String, value: String) {
    val colors = EnglishTheme.colors
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f), style = TextStyle(fontSize = 15.sp, color = colors.muted))
        Text(value, style = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = TABULAR_NUMBERS))
    }
}

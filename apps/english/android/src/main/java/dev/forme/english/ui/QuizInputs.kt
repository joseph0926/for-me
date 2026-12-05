package dev.forme.english.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.forme.english.speech.Speech
import dev.forme.english.study.QuizFormat
import dev.forme.english.study.Phase
import dev.forme.english.study.WordSession

// 단어 쓰기와 문장 배열 문제(0.5.0). 완성작 "밑줄"에 없는 화면이라 고르기 문제의 틀(지시문, 큰 문장, 왼쪽 선 힌트)과
// 같은 토큰(선택지 모서리 12dp, 1dp 테두리, 맞음과 틀림의 상태색)으로 만든다.

private val TileShape = RoundedCornerShape(12.dp)

private val PromptStyle = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold)

/** 답을 내기 전의 입력. 문제마다 새로 시작하며 화면이 가진다(WordSessionScreen). */
class QuizInput(
    val spelling: String,
    val onSpelling: (String) -> Unit,
    // 놓은 카드의 arrangeTiles 번호. 같은 낱말이 두 번 있어도 카드마다 따로 센다.
    val placed: List<Int>,
    val onPlaced: (List<Int>) -> Unit,
    val onSubmit: () -> Unit,
)

@Composable
fun MeaningQuiz(session: WordSession, input: QuizInput) {
    val item = session.item
    val wordOnly = item.format == QuizFormat.WordMeaning
    if (wordOnly) {
        Text(item.word.word, style = TextStyle(fontSize = 36.sp, fontWeight = FontWeight.Bold))
        Text("어떤 뜻이었나요?", style = PromptStyle, modifier = Modifier.padding(top = 16.dp))
    } else {
        Text("이 문장에서 ${item.word.word}의 뜻은 무엇인가요?", style = PromptStyle)
        MarkedSentence(item.sentence.en, TextStyle(fontSize = 22.sp, lineHeight = 32.sp), Modifier.padding(top = 16.dp))
    }
    if (session.phase == Phase.Recall) {
        OutlinedTextField(
            value = input.spelling,
            onValueChange = input.onSpelling,
            label = { Text(if (wordOnly) "기억나는 뜻" else "문장 속 뜻을 내 말로") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Done, hintLocales = LocaleList("ko")),
            keyboardActions = KeyboardActions(onDone = { input.onSubmit() }),
            modifier = Modifier.fillMaxWidth().padding(top = 24.dp),
        )
    } else {
        Text("내 답  ${session.meaningAttempt.orEmpty().ifBlank { "모르겠어요" }}", modifier = Modifier.padding(top = 24.dp))
        Text("단어 뜻  ${item.word.meaning}", modifier = Modifier.padding(top = 12.dp), style = PromptStyle)
        if (!wordOnly) Text(item.sentence.ko, modifier = Modifier.padding(top = 8.dp))
        if (session.phase == Phase.CheckMeaning) {
            Text("표현이 달라도 뜻이 통하면 맞았다고 표시하세요.", modifier = Modifier.padding(top = 16.dp))
        }
    }
}

@Composable
fun SpellQuiz(session: WordSession, speech: Speech, input: QuizInput) {
    val colors = EnglishTheme.colors
    val item = session.item
    val answered = session.phase == Phase.Answered
    Text("뜻에 맞는 영어 단어의 철자를 쓰세요", style = PromptStyle.copy(color = colors.muted))
    Text(
        item.sentence.ko,
        modifier = Modifier.padding(top = 12.dp),
        style = TextStyle(fontSize = 20.sp, lineHeight = 30.sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.01).em),
    )
    Text("뜻 ${item.word.meaning}", modifier = Modifier.padding(top = 6.dp), style = TextStyle(fontSize = 15.sp, color = colors.muted))
    // 답을 내기 전에는 빈칸을 두고, 낸 뒤에는 목표 단어에 형광펜을 그은 원래 문장을 보여 준다
    val sentenceStyle = TextStyle(fontSize = 22.sp, lineHeight = 34.sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.01).em)
    if (answered) {
        MarkedSentence(item.sentence.en, sentenceStyle, Modifier.padding(top = 20.dp))
        AnsweredRow(session, item.plainSentence, speech)
    } else {
        Text(item.blankedSentence, modifier = Modifier.padding(top = 20.dp), style = sentenceStyle)
    }
    val line = if (!answered) colors.ink else if (session.correct) colors.right else colors.wrong
    BasicTextField(
        value = if (answered) session.picked.orEmpty() else input.spelling,
        onValueChange = input.onSpelling,
        enabled = !answered,
        singleLine = true,
        textStyle = TextStyle(fontSize = 24.sp, fontWeight = FontWeight.Bold, color = if (answered) line else colors.ink),
        cursorBrush = SolidColor(colors.ink),
        // 철자를 익히는 문제라 자동 수정과 대문자 시작을 끄고, 입력기에 영어 자판을 청한다
        keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.None,
            autoCorrectEnabled = false,
            keyboardType = KeyboardType.Ascii,
            imeAction = ImeAction.Done,
            hintLocales = LocaleList("en"),
        ),
        keyboardActions = KeyboardActions(onDone = { if (input.spelling.isNotBlank()) input.onSubmit() }),
        modifier = Modifier
            .padding(top = 28.dp)
            .fillMaxWidth()
            .drawBehind { drawLine(line, Offset(0f, size.height), Offset(size.width, size.height), 2.dp.toPx()) }
            .padding(bottom = 8.dp),
    )
    HintLine(session.hintShown, "첫 글자", item.spellHint)
}

@Composable
fun ArrangeQuiz(session: WordSession, speech: Speech, input: QuizInput) {
    val colors = EnglishTheme.colors
    val item = session.item
    val answered = session.phase == Phase.Answered
    val tiles = item.arrangeTiles
    val pair = item.pair.takeIf { item.format == QuizFormat.Place }
    Text(if (pair != null) "두 빈칸에 넣을 카드를 위에서부터 고르세요" else "${item.word.word}를 써서 카드를 영어 어순으로 놓으세요", style = PromptStyle.copy(color = colors.muted))
    Text(
        if (pair != null) {
            val prompts = if (item.arrangeAnswer.first() == pair.first) listOf(pair.firstPrompt, pair.secondPrompt)
                else listOf(pair.secondPrompt, pair.firstPrompt)
            prompts.mapIndexed { index, prompt -> "${index + 1}. $prompt" }.joinToString("\n")
        } else item.phrase?.meaning ?: item.sentence.ko,
        modifier = Modifier.padding(top = 12.dp),
        style = TextStyle(fontSize = 20.sp, lineHeight = 30.sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.01).em),
    )
    // 놓은 카드 줄. 누르면 그 카드를 다시 아래로 돌려보낸다
    val line = colors.line
    FlowRow(
        modifier = Modifier
            .padding(top = 20.dp)
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .drawBehind { drawLine(line, Offset(0f, size.height), Offset(size.width, size.height), 1.dp.toPx()) }
            .padding(bottom = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (answered) {
            session.picked.orEmpty().split(" ").filter { it.isNotEmpty() }.forEach { WordTile(it, TileState.Placed, enabled = false) {} }
        } else {
            input.placed.forEach { index -> WordTile(tiles[index], TileState.Placed, enabled = true) { input.onPlaced(input.placed - index) } }
        }
    }
    if (answered) {
        if (!session.correct) {
            Text("정답", modifier = Modifier.padding(top = 20.dp), style = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Bold, color = colors.muted))
        }
        val answer = item.arrangeAnswer.joinToString(if (pair == null) " " else " / ")
        Text(answer, modifier = Modifier.padding(top = 8.dp), style = PromptStyle)
        if (pair == null) AnsweredRow(session, answer, speech)
    } else {
        // 아직 놓지 않은 카드. 놓은 카드는 자리를 비워 두지 않고 빠진다
        FlowRow(
            modifier = Modifier.padding(top = 20.dp).fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            tiles.indices.filter { it !in input.placed }.forEach { index ->
                WordTile(tiles[index], TileState.Idle, enabled = true) { input.onPlaced(input.placed + index) }
            }
        }
    }
    HintLine(session.hintShown, if (pair == null) "처음 두 낱말" else "첫 빈칸",
        if (pair == null) item.arrangeHint else item.arrangeAnswer.first())
}

/** 답을 낸 뒤 문장 아래 줄. 문장 소리와, 고르기 문제처럼 일정에 세는 복습이면 다음 복습 시점 배지를 둔다. */
@Composable
private fun AnsweredRow(session: WordSession, sentence: String, speech: Speech) {
    Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SpeakButton(sentence, "문장 듣기", speech)
        session.nextReview?.let { NextReviewBadge(it) }
    }
}

private enum class TileState { Idle, Placed }

@Composable
private fun WordTile(text: String, state: TileState, enabled: Boolean, onClick: () -> Unit) {
    val colors = EnglishTheme.colors
    Box(
        modifier = Modifier
            // 답을 낸 뒤의 카드는 누를 수 없지만 흐리게 하지 않는다(pressable은 쓸 수 없으면 흐리게 둔다)
            .then(if (enabled) Modifier.pressable(enabled = true, role = Role.Button, onClick = onClick) else Modifier)
            .border(1.dp, if (state == TileState.Placed) colors.ink else colors.line, TileShape)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Medium, color = colors.ink))
    }
}

/** 힌트는 고르기 문제의 "다른 예문"처럼 상자 대신 왼쪽 선 하나로 본문과 구분한다. */
@Composable
private fun HintLine(shown: Boolean, label: String, text: String) {
    val colors = EnglishTheme.colors
    AnimatedVisibility(shown, enter = fadeIn(tween(Motion.RISE_MS)) + slideInVertically(tween(Motion.RISE_MS, easing = Motion.Settle)) { it / 6 }) {
        val line = colors.line
        Column(
            Modifier
                .padding(top = 20.dp)
                .fillMaxWidth()
                .drawBehind { drawLine(line, Offset(1.5.dp.toPx(), 0f), Offset(1.5.dp.toPx(), size.height), 3.dp.toPx()) }
                .padding(start = 16.dp),
        ) {
            Text(label, style = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Bold, color = colors.muted))
            Text(text, modifier = Modifier.padding(top = 4.dp), style = TextStyle(fontSize = 17.sp, lineHeight = 27.sp))
        }
    }
}

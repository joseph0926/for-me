package dev.forme.english.study

import dev.forme.english.pack.Passage
import dev.forme.english.pack.QuestionKind

// 묶음의 문장은 줄이 바뀌거나 마침표 뒤 새 문장이 시작되는 곳에서 나눈다.
// Ms. Arden 같은 호칭과 코드 예시 속 기호(<.+?>, JSON.parse)는 한 문장에 둔다.
private val sentenceBoundary = Regex("""(?<!\bMs\.)(?<!\bMr\.)(?<=[.!?])\s+(?=[A-Z"\[])|\n+""")

/** 세부 문제의 근거가 들어 있는 원문 문장을 고른다. 본문 순서를 유지한다. */
fun Passage.withEvidenceQuestion(): Passage {
    val detail = questions.singleOrNull { it.kind == QuestionKind.Detail } ?: return this
    val sentences = text.split(sentenceBoundary).map { it.trim() }.filter {
        it.trimEnd('"').lastOrNull() in setOf('.', '!', '?') && it.count { ch -> ch == ' ' } >= 2
    }
    val answer = sentences.indices.singleOrNull { detail.evidence in sentences[it] } ?: return this
    if (sentences.size < 2) return this
    val question = detail.copy(
        prompt = "${detail.prompt}\n답의 근거가 되는 문장을 고르세요.",
        choices = sentences,
        answer = answer,
    )
    return copy(questions = questions.map { if (it.kind == QuestionKind.Detail) question else it })
}

// 오늘의 지문 한 회차. 완성작 "밑줄" screens/ReadingSession.tsx의 흐름(읽기, 문제 넷, 결과)을 화면 없이 옮긴다.
// 문제 결과는 마칠 때 한 번에 저장하고, 단어장 넣기는 누를 때마다 저장한다.

sealed interface ReadingPhase {
    data object Read : ReadingPhase

    /** picked는 고른 선택지 번호이고, 아직 고르지 않았으면 null이다. */
    data class Question(val index: Int, val picked: Int?) : ReadingPhase

    data object Summary : ReadingPhase
}

data class ReadingRun(
    val passage: Passage,
    val phase: ReadingPhase = ReadingPhase.Read,
    val answers: List<Boolean> = emptyList(),
    val retryChangedDetail: Boolean = false,
) {
    val score: Int get() = answers.count { it }

    /** 읽는 중에는 잃을 것이 없어 묻지 않고 닫는다. 문제를 시작했으면 푼 결과가 사라진다고 알린다. */
    val needsCloseConfirm: Boolean get() = phase is ReadingPhase.Question

    fun startQuestions() = if (phase == ReadingPhase.Read) copy(phase = ReadingPhase.Question(0, null)) else this

    fun choose(choice: Int): ReadingRun {
        val current = phase as? ReadingPhase.Question ?: return this
        if (current.picked != null) return this
        val question = passage.questions[current.index]
        if (choice !in question.choices.indices) return this
        return copy(
            phase = current.copy(picked = choice),
            answers = answers + (choice == question.answer),
            retryChangedDetail = retryChangedDetail || question.choices[choice] == question.previousValueSentence,
        )
    }

    fun next(): ReadingRun {
        val current = phase as? ReadingPhase.Question ?: return this
        if (current.picked == null) return this
        return if (current.index + 1 >= passage.questions.size) {
            copy(phase = ReadingPhase.Summary)
        } else {
            copy(phase = ReadingPhase.Question(current.index + 1, null))
        }
    }
}

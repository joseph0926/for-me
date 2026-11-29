package dev.forme.english.study

import dev.forme.english.pack.Sentence
import dev.forme.english.pack.Word

// 단어 복습과 새 단어 익히기 한 회차의 진행. 완성작 "밑줄" screens/WordSession.tsx의 규칙을 화면 없이 옮긴다.
// 화면은 이 값을 그리고, 저장은 answer()가 돌려주는 Answered로 한다.

/** 틀린 단어를 같은 날 다시 묻는 최대 횟수. 넘기면 다음 복습(내일)으로 넘긴다. */
const val MAX_RETRIES = 2

/** 새 단어가 이보다 적으면 이미 익힌 단어로 같은 단어 사이를 채운다(같은 단어 사이에 다른 문제를 두 개 이상 두려고). */
private const val MIN_ROUND_SIZE = 3

enum class SessionMode { Review, Learn }

enum class ItemKind { Explain, Quiz }

enum class Phase { Recall, Choose, Answered }

/**
 * 문제 하나. counted가 false면 같은 날 다시 묻거나 사이를 채우는 문제라 결과를 세지 않는다.
 * retries는 이 단어를 같은 날 몇 번째로 다시 묻는지다.
 */
data class SessionItem(
    val kind: ItemKind,
    val word: Word,
    val sentenceIndex: Int,
    val counted: Boolean,
    val retries: Int,
) {
    val sentence: Sentence get() = word.sentences[sentenceIndex % word.sentences.size]

    /**
     * 힌트는 답을 알려 주지 않고 같은 단어가 쓰인 다른 영어 예문으로 문맥을 하나 더 준다. 완성작처럼 지금 문장이 아닌 첫 예문을 쓴다.
     * 다음 문장(sentenceIndex + 1)을 쓰면 새 단어 익히기의 둘째 문제를 미리 보여 주게 된다.
     */
    val hintSentence: Sentence get() = word.sentences.firstOrNull { it != sentence } ?: sentence

    /** 같은 날 다시 물을 때는 늘 다른 문장을 고른다. */
    fun retry() = copy(sentenceIndex = sentenceIndex + 1, counted = false, retries = retries + 1)
}

/** 저장할 답 하나. scheduled가 참이면 이 답으로 단어의 복습 단계와 다음 날짜를 바꾼다. */
data class Answered(val wordId: String, val grade: Grade, val scheduled: Boolean)

data class WordSession(
    val mode: SessionMode,
    // 이번 회차의 대상 단어와 연 순간의 복습 단계. 사이를 채우는 단어는 넣지 않는다.
    val words: List<Word>,
    val stages: Map<String, Int>,
    // 진행 막대의 전체 수는 처음 문제 수로 고정한다. 틀려서 끝에 붙은 문제는 막대를 채운 뒤 "다시 n/m"으로 따로 센다.
    val baseCount: Int,
    val queue: List<SessionItem>,
    val position: Int = 0,
    val phase: Phase = Phase.Recall,
    val hintShown: Boolean = false,
    val picked: String? = null,
    val results: Map<String, List<Grade>> = emptyMap(),
    val finished: Boolean = false,
) {
    val item: SessionItem get() = queue[position]

    val correct: Boolean get() = picked != null && picked == item.word.meaning

    val inRetry: Boolean get() = position >= baseCount

    val progressDone: Int get() = if (inRetry) baseCount else position

    val retryLabel: String? get() = if (inRetry) "다시 ${position - baseCount + 1}/${queue.size - baseCount}" else null

    /** 아직 아무것도 답하지 않았으면 잃을 것이 없어 닫을 때 묻지 않는다. */
    val started: Boolean get() = position > 0 || phase != Phase.Recall

    /** 틀려서 이번 회차 끝에 다시 물을 문제 중 아직 보지 않은 수. */
    val pendingRetries: Int
        get() = queue.size - maxOf(position + if (phase == Phase.Answered) 1 else 0, baseCount)

    /** 같은 문제에는 늘 같은 순서가 오도록 단어 id와 문장 글자로 섞는다(완성작과 같은 방식). */
    val choices: List<String>
        get() {
            val options = listOf(item.word.meaning) + item.word.distractors
            val seed = (item.word.id + item.sentence.en).sumOf { it.code }
            return options.withIndex().sortedBy { (index, _) -> (seed * (index + 3)) % 17 }.map { it.value }
        }

    /** 답을 낸 뒤 문장 아래에 붙이는 다음 복습 시점. 일정에 세는 복습 문제에만 단다. */
    val nextReview: String?
        get() {
            if (phase != Phase.Answered || mode != SessionMode.Review || !item.counted) return null
            val grade = if (!correct) Grade.Fail else if (hintShown) Grade.Hinted else Grade.Pass
            return nextReviewLabel(nextStage(stages[item.word.id] ?: 0, grade))
        }

    fun showHint() = if (phase == Phase.Recall) copy(hintShown = true) else this

    fun openChoices() = if (phase == Phase.Recall && item.kind == ItemKind.Quiz) copy(phase = Phase.Choose) else this

    /** 선택지를 고른다. elapsedMs는 선택지를 연 뒤 지난 시간이다. 저장할 답이 없으면 Answered는 null이다. */
    fun answer(choice: String, elapsedMs: Long): Pair<WordSession, Answered?> {
        if (phase != Phase.Choose) return this to null
        val right = choice == item.word.meaning
        // 틀린 단어는 다른 문장으로 이번 회차 끝에 다시 묻는다. 같은 날 다시 맞힌 결과는 간격에 세지 않는다.
        val queue = if (!right && item.retries < MAX_RETRIES) queue + item.retry() else queue
        val answered = copy(queue = queue, phase = Phase.Answered, picked = choice)
        if (!item.counted) return answered to Answered(item.word.id, gradeFor(right, hintShown, elapsedMs), scheduled = false)
        val grade = gradeFor(right, hintShown, elapsedMs)
        val results = results + (item.word.id to (results[item.word.id].orEmpty() + grade))
        return answered.copy(results = results) to Answered(item.word.id, grade, scheduled = mode == SessionMode.Review)
    }

    fun next(): WordSession = when {
        item.kind == ItemKind.Quiz && phase != Phase.Answered -> this
        position + 1 >= queue.size -> copy(finished = true)
        else -> copy(position = position + 1, phase = Phase.Recall, hintShown = false, picked = null)
    }

    /** 새 단어를 몇 번 맞혔는지(익히기에서 단어마다 두 번 묻는다). */
    fun successes(wordId: String): Int = results[wordId].orEmpty().count { it != Grade.Fail }

    /** 복습 결과 줄에 적을 말. 첫 답이 틀렸으면 내일 복습이고, 아니면 첫 답으로 정해진 다음 복습 시점이다. */
    fun reviewOutcome(wordId: String): String {
        val first = results[wordId]?.firstOrNull() ?: return "내일 복습"
        return if (first == Grade.Fail) "내일 복습" else nextReviewLabel(nextStage(stages[wordId] ?: 0, first))
    }

    val firstTryRight: Int get() = words.count { word -> results[word.id]?.firstOrNull()?.let { it != Grade.Fail } ?: false }

    companion object {
        /** 복습: 단어마다 지금 단계에 맞춘 문장 하나로 묻는다. 단계가 오르면 다른 문장이 나온다. */
        fun review(words: List<Word>, stages: Map<String, Int>): WordSession {
            val queue = words.map { SessionItem(ItemKind.Quiz, it, stages[it.id] ?: 0, counted = true, retries = 0) }
            return WordSession(SessionMode.Review, words, stages, queue.size, queue)
        }

        /**
         * 새 단어: 설명을 먼저 보고, 단어마다 서로 다른 문장에서 두 번 맞힌다. 같은 단어 사이에는 다른 문제를 두 개 이상 둔다.
         * 새 단어가 셋보다 적으면 이미 익힌 단어(fillers)로 사이를 채우고 그 결과는 세지 않는다.
         */
        fun learn(words: List<Word>, fillers: List<Word>): WordSession {
            val explain = words.map { SessionItem(ItemKind.Explain, it, 0, counted = false, retries = 0) }
            val fill = fillers.take((MIN_ROUND_SIZE - words.size).coerceAtLeast(0))
            fun round(sentenceIndex: Int) =
                words.map { SessionItem(ItemKind.Quiz, it, sentenceIndex, counted = true, retries = 0) } +
                    fill.map { SessionItem(ItemKind.Quiz, it, sentenceIndex, counted = false, retries = MAX_RETRIES) }
            val queue = explain + round(1) + round(2)
            return WordSession(SessionMode.Learn, words, emptyMap(), queue.size, queue)
        }
    }
}

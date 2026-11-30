package dev.forme.english.study

import dev.forme.english.pack.Sentence
import dev.forme.english.pack.Word
import kotlin.random.Random

// 단어 복습과 새 단어 익히기 한 회차의 진행. 완성작 "밑줄" screens/WordSession.tsx의 규칙을 화면 없이 옮긴다.
// 화면은 이 값을 그리고, 저장은 answer()가 돌려주는 Answered로 한다.

/** 틀린 단어를 같은 날 다시 묻는 최대 횟수. 넘기면 다음 복습(내일)으로 넘긴다. */
const val MAX_RETRIES = 2

/** 세 번째 예문은 첫 학습에서 보여 주지 않는다. */
internal const val FIRST_REVIEW_SENTENCE = 2

/** 새 단어가 이보다 적으면 이미 익힌 단어로 같은 단어 사이를 채운다(같은 단어 사이에 다른 문제를 QUIZ_GAP개 이상 두려고). */
private const val MIN_ROUND_SIZE = 3

enum class SessionMode { Review, Learn }

enum class ItemKind { Explain, Quiz }

/** Recall은 아직 답하지 않은 상태다. 고르기는 Recall에서 뜻을 떠올린 뒤 Choose로 선택지를 열고, 쓰기와 배열은 Recall에서 바로 답한다. */
enum class Phase { Recall, Choose, CheckMeaning, Answered }

/**
 * 문제를 묻는 형식. 2026-11-29 사용자 피드백 "단어 암기 방법이 빈약함 -> 전체 문장 번역이나 단어 쓰기등도 추가 고려"로
 * 뜻 고르기에 단어 쓰기와 문장 배열을 더했다. code는 학습 기록(answers.format)에 남는 값이라 바꾸지 않는다.
 */
enum class QuizFormat(val code: String) {
    /** 영어 예문 속 단어의 뜻을 넷 중에서 고른다. */
    Choice("choice"),

    /** 한국어 해석과 뜻을 보고 영어 예문의 빈칸에 들어갈 단어를 쓴다. */
    Spell("spell"),

    /** 한국어 해석을 보고 영어 예문의 낱말 카드를 순서대로 놓는다. */
    Arrange("arrange"),
    Meaning("meaning"),
    Place("place"),
}

/** 복습의 첫 답은 항상 보기 없이 뜻을 묻고, 이어지는 연습에서 이 형식을 쓴다. */
internal fun practiceFormat(word: Word): QuizFormat = when (word.id) {
    in pairByWord -> QuizFormat.Place
    in phraseByWord -> QuizFormat.Arrange
    else -> QuizFormat.Spell
}

/** 쓰기 답을 견줄 때 대소문자, 앞뒤 공백, 굽은 아포스트로피를 무시한다. */
internal fun normalizeSpelling(text: String): String = text.trim().replace('’', '\'').replace(Regex("\\s+"), " ").lowercase()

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
    val format: QuizFormat = QuizFormat.Choice,
) {
    val sentence: Sentence get() = word.sentences[sentenceIndex % word.sentences.size]

    /**
     * 고르기 힌트는 답을 알려 주지 않고 같은 단어가 쓰인 다른 영어 예문으로 문맥을 하나 더 준다. 완성작처럼 지금 문장이 아닌 첫 예문을 쓴다.
     * 다음 문장(sentenceIndex + 1)을 쓰면 새 단어 익히기의 둘째 문제를 미리 보여 주게 된다.
     */
    val hintSentence: Sentence get() = word.sentences.firstOrNull { it != sentence } ?: sentence

    /** 예문에서 [[ ]]로 감싼 형태(활용형일 수 있음). 쓰기 문제의 정답이다. */
    val target: String get() = sentence.en.substringAfter("[[").substringBefore("]]")

    /** [[ ]]를 뺀 영어 예문. 배열 문제의 정답이다. */
    val plainSentence: String get() = sentence.en.replace("[[", "").replace("]]", "")

    /** 쓰기 문제에 보여 줄 예문. 목표 단어 자리를 늘 같은 길이로 비운다(길이가 다르면 힌트 없이 글자 수가 드러난다). */
    val blankedSentence: String get() = sentence.en.replace("[[$target]]", "________")

    /**
     * 쓰기 힌트는 첫 글자와 글자 수다. 다른 예문을 보여 주면 단어 철자가 그대로 드러난다.
     * 배열 힌트는 문장의 첫 두 낱말이다.
     */
    val spellHint: String get() = target.first() + " _".repeat(target.length - 1) + " (${target.length}글자)"

    val arrangeHint: String get() = arrangeAnswer.take(2).joinToString(" ")

    /** 배열 정답을 낱말 카드로 나눈 것. 문장부호는 앞 낱말에 붙여 둔다. */
    val pair: WordPair? get() = pairByWord[word.id]
    val phrase: Phrase? get() = phraseByWord[word.id]
    val arrangeAnswer: List<String> get() = if (format == QuizFormat.Place) {
        val prompts = requireNotNull(pair)
        if (sentenceIndex % 2 == 0) listOf(prompts.first, prompts.second) else listOf(prompts.second, prompts.first)
    } else (phrase?.english ?: plainSentence).split(Regex("\\s+")).filter { it.isNotEmpty() }

    /** 배열 문제에 섞어서 보여 줄 카드. 같은 문제는 늘 같은 순서이고, 정답 순서 그대로 나오지 않게 한다. */
    val arrangeTiles: List<String>
        get() {
            val answer = arrangeAnswer
            val seed = (word.id + sentence.en).sumOf { it.code }
            val shuffled = answer.shuffled(Random(seed))
            if (format == QuizFormat.Place) return shuffled
            return if (shuffled == answer && answer.size > 1) answer.drop(1) + answer.first() else shuffled
        }

    /** 단어 형태를 다르게 썼어도 원형이면 맞힌 것으로 본다. 이 문제는 철자를 익히려는 것이지 활용을 묻는 것이 아니다. */
    fun isCorrect(response: String): Boolean = when (format) {
        QuizFormat.Choice -> response == word.meaning
        QuizFormat.Spell -> normalizeSpelling(response).let { it == normalizeSpelling(target) || it == normalizeSpelling(word.word) }
        QuizFormat.Meaning -> response == Grade.Pass.code
        QuizFormat.Place, QuizFormat.Arrange -> response == arrangeAnswer.joinToString(" ")
    }

    /** 뜻을 잊었으면 보기로 다시 익히고, 다음 시도에서 보기를 가린다. 첫날에는 마지막 예문을 쓰지 않는다. */
    fun retry(mode: SessionMode) = copy(
        sentenceIndex = (sentenceIndex + 1) % (if (mode == SessionMode.Learn) FIRST_REVIEW_SENTENCE else word.sentences.size),
        counted = false,
        retries = retries + 1,
        format = if (format == QuizFormat.Meaning && retries == 0) QuizFormat.Choice else QuizFormat.Meaning,
    )
}

/** 저장할 답 하나. scheduled가 참이면 이 답으로 단어의 복습 단계와 다음 날짜를 바꾼다. */
data class Answered(val wordId: String, val grade: Grade, val scheduled: Boolean, val format: QuizFormat = QuizFormat.Choice)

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
    val meaningAttempt: String? = null,
    val meaningAnswerId: Long? = null,
    val picked: String? = null,
    val results: Map<String, List<Grade>> = emptyMap(),
    val finished: Boolean = false,
    val saveFailed: Boolean = false,
    val spacingWords: List<Word> = emptyList(),
) {
    val item: SessionItem get() = queue[position]

    val correct: Boolean get() = picked?.let(item::isCorrect) ?: false

    val inRetry: Boolean get() = mode == SessionMode.Review && position >= baseCount

    val progressTotal: Int get() = if (mode == SessionMode.Learn) queue.size else baseCount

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

    fun checkMeaning(response: String, answerId: Long): WordSession =
        if (phase == Phase.Recall && item.format == QuizFormat.Meaning) {
            copy(phase = Phase.CheckMeaning, meaningAttempt = response, meaningAnswerId = answerId)
        } else this

    fun showHint() = if (phase == Phase.Recall && item.format != QuizFormat.Meaning) copy(hintShown = true) else this

    fun openChoices() =
        if (phase == Phase.Recall && item.kind == ItemKind.Quiz && item.format == QuizFormat.Choice) copy(phase = Phase.Choose) else this

    /** 고르기는 선택지를 연 뒤에, 쓰기와 배열은 떠올리는 화면에서 바로 답한다. */
    private val answerable: Boolean
        get() = item.kind == ItemKind.Quiz && phase == when (item.format) {
            QuizFormat.Choice -> Phase.Choose
            QuizFormat.Meaning -> Phase.CheckMeaning
            else -> Phase.Recall
        }

    /**
     * 답을 낸다. response는 고른 뜻, 쓴 단어, 놓은 카드를 공백으로 이은 문장 중 하나다.
     * elapsedMs는 선택지를 연 뒤 지난 시간이고 고르기의 즉답 판정에만 쓴다. 저장할 답이 없으면 Answered는 null이다.
     */
    fun answer(response: String, elapsedMs: Long): Pair<WordSession, Answered?> {
        if (!answerable) return this to null
        if (item.format == QuizFormat.Meaning &&
            (response !in listOf(Grade.Pass.code, Grade.Fail.code) || (meaningAttempt.isNullOrBlank() && response == Grade.Pass.code))
        ) return this to null
        val right = item.isCorrect(response)
        // 틀린 단어는 다른 문장으로 이번 회차 끝에 다시 묻는다. 같은 날 다시 맞힌 결과는 간격에 세지 않는다.
        val needsRetry = !right || hintShown || (!item.counted && item.format == QuizFormat.Choice)
        val queue = when {
            mode == SessionMode.Learn -> if (!right && item.format == QuizFormat.Meaning && item.counted && item.retries == 0) {
                addLearningRetry()
            } else queue
            needsRetry && item.retries < MAX_RETRIES -> queue + item.retry(mode)
            else -> queue
        }
        val answered = copy(queue = queue, phase = Phase.Answered, picked = response)
        // 쓰기와 배열은 4초 안에 끝낼 수 없는 형식이라 즉답을 따로 두지 않는다(맞히면 성공).
        val grade = gradeFor(right, hintShown, if (item.format == QuizFormat.Choice) elapsedMs else Long.MAX_VALUE)
        if (!item.counted || (mode == SessionMode.Learn && item.format != QuizFormat.Meaning)) return answered to Answered(item.word.id, grade, scheduled = false, format = item.format)
        val results = results + (item.word.id to (results[item.word.id].orEmpty() + grade))
        return answered.copy(results = results) to
            Answered(item.word.id, grade, scheduled = mode == SessionMode.Review, format = item.format)
    }

    fun next(): WordSession = when {
        item.kind == ItemKind.Quiz && phase != Phase.Answered -> this
        position + 1 >= queue.size -> copy(finished = true)
        else -> copy(position = position + 1, phase = Phase.Recall, hintShown = false, picked = null, meaningAttempt = null, meaningAnswerId = null)
    }

    /** 뜻을 짧게 다시 확인하고, 다른 단어 문제 두 개를 지난 뒤 한 번만 혼자 다시 답한다. */
    private fun addLearningRetry(): List<SessionItem> {
        val rest = queue.drop(position + 1)
        val untilCheck = rest.withIndex().filter { it.value.kind == ItemKind.Quiz && it.value.word.id != item.word.id }
            .take(QUIZ_GAP)
        val split = untilCheck.lastOrNull()?.index?.plus(1) ?: 0
        val extra = spacingWords.filter { word -> untilCheck.none { it.value.word.id == word.id } }
            .take(QUIZ_GAP - untilCheck.size)
        val help = item.copy(format = QuizFormat.Choice, sentenceIndex = 0, counted = false, retries = 1)
        val spaced = extra.map { word -> SessionItem(ItemKind.Quiz, word, 0, counted = false, retries = MAX_RETRIES) }
        val check = item.copy(retries = MAX_RETRIES)
        return queue.take(position + 1) + help + rest.take(split) + spaced + check + rest.drop(split)
    }

    val recalledWordIds: Set<String> get() = results.filterValues { it.lastOrNull() == Grade.Pass }.keys

    /** 복습 결과 줄에 적을 말. 첫 답이 틀렸으면 내일 복습이고, 아니면 첫 답으로 정해진 다음 복습 시점이다. */
    fun reviewOutcome(wordId: String): String {
        val first = results[wordId]?.firstOrNull() ?: return "내일 복습"
        return if (first == Grade.Fail) "내일 복습" else nextReviewLabel(nextStage(stages[wordId] ?: 0, first))
    }

    val firstTryRight: Int get() = words.count { word -> results[word.id]?.firstOrNull()?.let { it != Grade.Fail } ?: false }

    companion object {
        fun review(words: List<Word>, stages: Map<String, Int>, random: Random, fillers: List<Word> = emptyList()): WordSession {
            val ordered = words.shuffled(random)
            val checks = ordered.map { word ->
                val stage = stages[word.id] ?: 1
                val index = if (stage <= 1) FIRST_REVIEW_SENTENCE else (stage + 1) % word.sentences.size
                SessionItem(ItemKind.Quiz, word, index, counted = true, retries = 0, format = QuizFormat.Meaning)
            }
            val between = fillers.shuffled(random).take((MIN_ROUND_SIZE - words.size).coerceAtLeast(0)).map { word ->
                SessionItem(ItemKind.Quiz, word, 0, counted = false, retries = MAX_RETRIES, format = QuizFormat.Spell)
            }
            val practice = checks.map { first ->
                first.copy(sentenceIndex = (first.sentenceIndex + 1) % first.word.sentences.size,
                    counted = false, format = practiceFormat(first.word))
            }
            val queue = checks + between + practice
            return WordSession(SessionMode.Review, words, stages, queue.size, queue)
        }

        /** 설명과 준비 문제 뒤에는 다른 예문에서 보기 없이 뜻을 묻는다. 마지막 예문은 다음 날에 쓴다. */
        fun learn(words: List<Word>, fillers: List<Word>, random: Random): WordSession {
            val order = words.shuffled(random)
            // 문맥 짝이나 표현이 있는 단어는 해당 카드 문제를 쓰고, 나머지는 고르기와 영어 쓰기로 나눈다.
            val ordinary = order.filter { practiceFormat(it) == QuizFormat.Spell }
            val choiceIds = ordinary.filterIndexed { index, _ -> index % 2 == 0 }.map { it.id }.toSet()
            fun prep(word: Word) = if (word.id in choiceIds) QuizFormat.Choice else practiceFormat(word)
            val tracks = order.map { word ->
                listOf(
                    Step(SessionItem(ItemKind.Explain, word, 0, counted = false, retries = 0), 0),
                    Step(SessionItem(ItemKind.Quiz, word, 0, counted = true, retries = 0, format = prep(word)), EXPLAIN_GAP),
                    Step(SessionItem(ItemKind.Quiz, word, 1, counted = true, retries = 0, format = QuizFormat.Meaning), QUIZ_GAP),
                )
            }
            val spacers = fillers.distinctBy { it.id }.filter { filler -> words.none { it.id == filler.id } }
            val fill = spacers.take((MIN_ROUND_SIZE - words.size).coerceAtLeast(0))
            val fillTracks = fill.map { word ->
                listOf(
                    Step(SessionItem(ItemKind.Quiz, word, 0, counted = false, retries = MAX_RETRIES), 0),
                    Step(SessionItem(ItemKind.Quiz, word, 1, counted = false, retries = MAX_RETRIES, format = QuizFormat.Spell), QUIZ_GAP),
                )
            }
            val plain = if (words.size == 5) fiveWordOrder(tracks) else tracks.map { it[0].item } + tracks.map { it[1].item } + fillTracks.map { it[0].item } +
                tracks.map { it[2].item } + fillTracks.map { it[1].item }
            val queue = arrange(tracks + fillTracks, random, plain, ::learnShuffleScore, maxLearnShuffleScore(words.size))
            return WordSession(SessionMode.Learn, words, emptyMap(), queue.size, queue, spacingWords = spacers.take(4))
        }

        /**
         * 순서가 얼마나 덜 반복되는지. 설명과 첫 문제, 첫 문제와 둘째 문제의 두 쌍에서 같은 자리에 오지 않은 단어 수를 센다.
         * 전체 순서만 다르면 앞 몇 단어가 그대로여도 "순서대로" 느껴지므로(2026-11-29 가상 기기 확인), 자리마다 센다.
         * 두 쌍이 모두 달라지는 것을 먼저 보려고 작은 쪽에 큰 무게를 준다. 사이를 채우는 단어는 보지 않는다.
         */
        internal fun learnShuffleScore(queue: List<SessionItem>): Int {
            fun order(kind: ItemKind, sentenceIndex: Int) =
                queue.filter { it.kind == kind && it.sentenceIndex == sentenceIndex && (kind == ItemKind.Explain || it.counted) }
                    .map { it.word.id }
            fun moved(a: List<String>, b: List<String>) = a.indices.count { a[it] != b.getOrNull(it) }
            val explained = order(ItemKind.Explain, 0)
            val first = order(ItemKind.Quiz, 0)
            val second = order(ItemKind.Quiz, 1)
            val toFirst = moved(explained, first)
            val toSecond = moved(first, second)
            val orderScore = minOf(toFirst, toSecond) * (2 * explained.size + 1) + toFirst + toSecond
            val quizzes = queue.filter { it.kind == ItemKind.Quiz }
            val firstRecall = quizzes.indexOfFirst { it.format == QuizFormat.Meaning }
            val lastPrep = quizzes.indexOfLast { it.format != QuizFormat.Meaning && it.counted }
            val longRun = quizzes.windowed(4).any { run -> run.all { it.format == run.first().format } }
            val noIntroBlock = queue.windowed(3).none { run -> run.all { it.kind == ItemKind.Explain } }
            val choices = quizzes.withIndex().filter { it.value.format == QuizFormat.Choice }
            val choiceMixed = choices.size < 2 || (choices.first().index < firstRecall && choices.last().index > firstRecall)
            val recallBlock = quizzes.windowed(4).any { run -> run.all { it.format == QuizFormat.Meaning } }
            val mixed = firstRecall in 0 until lastPrep &&
                (explained.size != 5 || (noIntroBlock && choiceMixed && !recallBlock))
            return 2 * orderScore + (if (mixed) MIX_BONUS else 0) + (if (longRun) 0 else 1)
        }

        /** 두 쌍 모두 모든 단어가 자리를 옮긴 경우의 점수. 이 점수가 나오면 더 시도하지 않는다. */
        private const val MIX_BONUS = 1000
        private fun maxLearnShuffleScore(count: Int) = MIX_BONUS + 2 * (count * (2 * count + 1) + 2 * count) + 1
    }
}

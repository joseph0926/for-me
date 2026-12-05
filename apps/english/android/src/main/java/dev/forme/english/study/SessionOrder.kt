package dev.forme.english.study

import dev.forme.english.pack.Word
import java.time.LocalDate
import kotlin.random.Random

const val QUIZ_GAP = 2

fun sessionRandom(today: LocalDate): Random = Random(today.toEpochDay())

/** 설명과 바로 다음 질문을 붙이고, 새 예문은 다른 단어를 거친 뒤에 낸다. */
internal fun learningOrder(words: List<Word>, fillers: List<Word>, random: Random): List<SessionItem> = buildList {
    fun recallMeaning(word: Word) =
        SessionItem(ItemKind.Quiz, word, 0, counted = false, retries = 0, format = QuizFormat.WordMeaning)

    val introductions = buildList {
        for ((index, word) in words.withIndex()) {
            add(SessionItem(ItemKind.Explain, word, 0, counted = false, retries = 0))
            add(recallMeaning(word))
            if (index >= QUIZ_GAP) add(recallMeaning(words[index - QUIZ_GAP]))
        }
        for (word in fillers) {
            add(SessionItem(ItemKind.Quiz, word, 0, counted = false, retries = MAX_RETRIES))
        }

        for (word in words.takeLast(QUIZ_GAP)) {
            add(recallMeaning(word))
        }
        for (word in fillers) {
            add(SessionItem(ItemKind.Quiz, word, 1, counted = false, retries = MAX_RETRIES, format = QuizFormat.Spell))
        }
    }

    val remainingIntroductions = ArrayDeque(introductions)
    // 네 단어 이상이면 새 예문의 두 번째 단어를 바꿔 설명 순서가 답의 단서가 되지 않게 한다.
    val sentences = ArrayDeque(words.toMutableList().apply {
        if (size >= 4) add(1, removeAt(2))
    })
    val practice = words.shuffled(random).toMutableList()

    fun spacedAfter(word: Word, format: QuizFormat, gap: Int): Boolean {
        val last = indexOfLast { it.word == word }
        return last >= 0 && this[last].format == format &&
            subList(last + 1, size).count { it.kind == ItemKind.Quiz } >= gap
    }

    fun addSentence() {
        add(SessionItem(ItemKind.Quiz, sentences.removeFirst(), 1, counted = true, retries = 0, format = QuizFormat.Meaning))
    }

    fun addPractice(word: Word) {
        practice.remove(word)
        add(SessionItem(ItemKind.Quiz, word, 0, counted = false, retries = 0, format = practiceFormat(word)))
    }

    while (remainingIntroductions.isNotEmpty() || sentences.isNotEmpty() || practice.isNotEmpty()) {
        val previous = lastOrNull()
        val readyPractice = practice.firstOrNull { spacedAfter(it, QuizFormat.Meaning, 1) }
        val readySentence = sentences.firstOrNull()?.let { word ->
            // 첫 뜻 쓰기와 중간 확인이 모두 끝난 뒤에만 새 예문을 공개한다.
            remainingIntroductions.none { it.word == word } && spacedAfter(word, QuizFormat.WordMeaning, QUIZ_GAP)
        } == true
        when {
            previous?.kind == ItemKind.Explain -> add(remainingIntroductions.removeFirst())
            readyPractice != null && previous?.format?.asksForMeaning == true -> addPractice(readyPractice)
            readySentence && previous?.format != QuizFormat.Meaning -> addSentence()
            remainingIntroductions.isNotEmpty() -> add(remainingIntroductions.removeFirst())
            readyPractice != null -> addPractice(readyPractice)
            // 다른 문제가 남지 않은 작은 회차에서도 남은 단어를 끝까지 출제한다.
            sentences.isNotEmpty() -> addSentence()
            else -> addPractice(practice.first())
        }
    }
}

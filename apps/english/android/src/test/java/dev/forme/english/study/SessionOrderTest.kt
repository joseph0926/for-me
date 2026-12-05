package dev.forme.english.study

import dev.forme.english.pack.Sentence
import dev.forme.english.pack.Word
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// 2026-11-29 사용자 피드백 "3개 단어 학습이면 3개 차례대로 보여주고 문제도 순서대로 나옴"의 순서 규칙.
class SessionOrderTest {
    private fun word(id: String) = Word(
        id = id,
        word = id,
        pron = "발음",
        meaning = "$id 뜻",
        sentences = (1..3).map { Sentence("Sentence $it with [[$id]].", "해석 $it") },
        distractors = listOf("$id 오답1", "$id 오답2", "$id 오답3"),
    )

    private fun words(count: Int) = (1..count).map { word("new$it") }

    private val fillers = (1..3).map { word("known$it") }

    private val seeds = 0 until 100

    @Test
    fun `설명 직후에는 단어만 묻고 다른 두 문제 뒤 새 예문에서 뜻을 물은 뒤 활용을 연습한다`() {
        for (count in 1..5) for (seed in seeds) {
            val session = WordSession.learn(words(count), fillers, Random(seed))
            for (word in session.words) {
                val items = session.queue.withIndex().filter { it.value.word == word }
                assertEquals(5, items.size)
                val (intro, immediate, repeated, delayed, practice) = items
                assertEquals(ItemKind.Explain, intro.value.kind)
                assertEquals(intro.index + 1, immediate.index)
                assertEquals(QuizFormat.WordMeaning, immediate.value.format)
                assertTrue(!immediate.value.counted)
                assertEquals(QuizFormat.Meaning, delayed.value.format)
                assertEquals(1, delayed.value.sentenceIndex)
                assertTrue(delayed.value.counted)
                assertEquals(QuizFormat.WordMeaning, repeated.value.format)
                assertTrue(!repeated.value.counted)
                for ((previous, next) in listOf(immediate to repeated, repeated to delayed)) {
                    val between = session.queue.subList(previous.index + 1, next.index)
                    assertTrue(between.count { it.kind == ItemKind.Quiz && it.word != word } >= 2)
                }
                assertEquals(practiceFormat(word), practice.value.format)
                assertTrue(!practice.value.counted)
            }
            assertTrue(session.queue.filter { it.word in fillers }.none { it.counted })
            if (count >= 4) {
                val intro = session.queue.filter { it.kind == ItemKind.Explain }.map { it.word }
                val delayed = session.queue.filter { it.counted }.map { it.word }
                assertNotEquals(intro, delayed)
                val firstWord = intro.first()
                val repeatAt = session.queue.indexOfLast { it.word == firstWord && it.format == QuizFormat.WordMeaning }
                assertTrue(repeatAt < session.queue.indexOfLast { it.kind == ItemKind.Explain })
            }
        }
    }

    @Test
    fun `네 단어 회차에서 뜻만 다시 묻는 문제와 새 예문과 활용 문제를 섞는다`() {
        val input = listOf(word("reluctant"), word("implicit"), word("ambiguous"), word("resident"))
        for (seed in seeds) {
            val queue = WordSession.learn(input, emptyList(), Random(seed)).queue
            val lastRepeat = queue.indexOfLast { it.format == QuizFormat.WordMeaning }
            val firstSentence = queue.indexOfFirst { it.counted }
            val firstPractice = queue.indexOfFirst { it.kind == ItemKind.Quiz && !it.format.asksForMeaning }
            assertEquals(20, queue.size)
            assertTrue(firstSentence in 0 until lastRepeat)
            assertTrue(firstPractice in 0 until lastRepeat)
            assertTrue(firstPractice < queue.indexOfLast { it.counted })
            for (practice in queue.filter { it.kind == ItemKind.Quiz && !it.format.asksForMeaning }) {
                assertTrue(queue[queue.indexOf(practice) - 1].word != practice.word)
            }
        }
    }

    @Test
    fun `같은 시드면 같은 순서이고 시드가 달라지면 순서도 달라진다`() {
        val sameSeed = WordSession.learn(words(5), emptyList(), Random(7)).queue
        assertEquals(sameSeed, WordSession.learn(words(5), emptyList(), Random(7)).queue)
        val distinct = seeds.map { WordSession.learn(words(5), emptyList(), Random(it)).queue }.distinct()
        assertTrue(distinct.size > 1)
    }

    @Test
    fun `같은 날짜는 같은 순서를 준다`() {
        val day = java.time.LocalDate.of(2026, 11, 30)
        assertEquals(
            WordSession.learn(words(5), emptyList(), sessionRandom(day)).queue,
            WordSession.learn(words(5), emptyList(), sessionRandom(day)).queue,
        )
    }

    @Test
    fun `복습은 모든 첫 답을 확인한 뒤 같은 단어를 다른 형식으로 묻는다`() {
        val input = words(5)
        val stages = input.associate { it.id to 1 }
        val orders = seeds.map { seed -> WordSession.review(input, stages, Random(seed)).queue.filter { it.counted }.map { it.word.id } }
        assertTrue(orders.all { it.sorted() == input.map { word -> word.id }.sorted() })
        assertTrue(orders.any { it != input.map { word -> word.id } })
        assertEquals(orders[3], WordSession.review(input, stages, Random(3)).queue.filter { it.counted }.map { it.word.id })
    }

    @Test
    fun `채울 단어가 없어도 모든 새 단어의 뜻을 세 번 묻는다`() {
        val session = WordSession.learn(words(2), emptyList(), Random(0))
        assertEquals(4, session.queue.count { it.format == QuizFormat.WordMeaning })
        assertEquals(2, session.queue.count { it.format == QuizFormat.Meaning && it.counted })
    }
}

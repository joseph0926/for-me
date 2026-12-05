package dev.forme.english.study

import dev.forme.english.pack.Sentence
import dev.forme.english.pack.Word
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class WordSessionTest {
    private fun word(id: String) = Word(
        id = id,
        word = id,
        pron = "발음",
        meaning = "$id 뜻",
        sentences = (1..3).map { Sentence("Sentence $it with [[$id]].", "해석 $it") },
        distractors = listOf("$id 오답1", "$id 오답2", "$id 오답3"),
    )

    private val ensure = word("ensure")
    private val retrieve = word("retrieve")

    /** 형식에 맞는 정답을 낸다. 고르기는 뜻, 쓰기는 예문 속 형태, 배열은 예문 낱말을 차례로 이은 문장이다. */
    private fun WordSession.pickRight(elapsedMs: Long = 10_000): Pair<WordSession, Answered?> {
        val response = when (item.format) {
            QuizFormat.Choice -> item.word.meaning
            QuizFormat.Spell -> item.sentence.en.substringAfter("[[").substringBefore("]]")
            QuizFormat.Place, QuizFormat.Arrange -> item.arrangeAnswer.joinToString(" ")
            QuizFormat.WordMeaning, QuizFormat.Meaning -> return checkMeaning("내 답", 42).answer(Grade.Pass.code, elapsedMs)
        }
        return openChoices().answer(response, elapsedMs)
    }
    private fun WordSession.pickWrong() = if (item.format.asksForMeaning) {
        checkMeaning("", 42).answer(Grade.Fail.code, 10_000)
    } else openChoices().answer(item.word.distractors[0], 10_000)

    @Test
    fun `복습 일정은 1, 3, 7, 14, 30일이고 30일 간격에서 맞히면 졸업한다`() {
        assertEquals(listOf(1, 3, 7, 14, 30), (1..5).map { daysUntilNext(it) })
        assertEquals(GRADUATED_STAGE, nextStage(5, Grade.Pass))
        assertNull(nextDue(GRADUATED_STAGE, LocalDate.of(2026, 11, 29)))
    }

    @Test
    fun `틀리면 첫 간격으로 돌아가고 힌트 뒤 맞히면 간격을 그대로 두며 성공과 즉답은 한 단계 올린다`() {
        assertEquals(1, nextStage(4, Grade.Fail))
        assertEquals(3, nextStage(3, Grade.Hinted))
        assertEquals(1, nextStage(0, Grade.Hinted))
        assertEquals(4, nextStage(3, Grade.Pass))
        assertEquals(4, nextStage(3, Grade.Instant))
    }

    @Test
    fun `선택지를 연 지 4초 안에 맞히면 즉답이고 힌트를 봤으면 힌트 뒤 성공이다`() {
        assertEquals(Grade.Instant, gradeFor(correct = true, hinted = false, elapsedMs = 3_999))
        assertEquals(Grade.Pass, gradeFor(correct = true, hinted = false, elapsedMs = 4_000))
        assertEquals(Grade.Hinted, gradeFor(correct = true, hinted = true, elapsedMs = 1_000))
        assertEquals(Grade.Fail, gradeFor(correct = false, hinted = false, elapsedMs = 1_000))
    }

    @Test
    fun `복습 답은 일정에 반영할 답으로 돌려주고 첫 답의 다음 복습 시점을 보여 준다`() {
        val session = WordSession.review(listOf(ensure), mapOf("ensure" to 2), Random(0))
        val (answered, saved) = session.pickRight()
        assertEquals(Answered("ensure", Grade.Pass, scheduled = true, format = QuizFormat.Meaning), saved)
        assertEquals("1주 뒤 복습", answered.nextReview)
    }

    @Test
    fun `틀린 단어는 다른 문장으로 끝에 다시 묻고 그 답은 일정에 세지 않는다`() {
        val session = WordSession.review(listOf(ensure, retrieve), mapOf("ensure" to 1, "retrieve" to 1), Random(0))
        val (wrong, failed) = session.pickWrong()
        assertEquals(Grade.Fail, failed?.grade)
        assertEquals(5, wrong.queue.size)
        assertTrue(wrong.queue.first().sentence != wrong.queue.last().sentence)

        var atRetry = wrong.next()
        while (!atRetry.inRetry) atRetry = atRetry.pickRight().first.next()
        assertEquals("다시 1/1", atRetry.retryLabel)
        assertEquals(4, atRetry.progressDone)
        val (_, retried) = atRetry.pickRight()
        assertEquals(false, retried?.scheduled)
    }

    @Test
    fun `같은 날 다시 묻기는 단어마다 두 번까지다`() {
        var session = WordSession.review(listOf(ensure), mapOf("ensure" to 1), Random(0))
        session = session.pickWrong().first.next()
        session = session.pickRight().first.next()
        assertEquals(QuizFormat.Choice, session.item.format)
        session = session.pickRight().first.next()
        assertEquals(QuizFormat.Meaning, session.item.format)
        session = session.pickWrong().first
        assertEquals(4, session.queue.size)
        assertTrue(session.next().finished)
    }

    @Test
    fun `새 단어 결과는 새 문장의 뜻으로만 판정한다`() {
        val filler = word("known")
        val session = WordSession.learn(listOf(ensure), fillers = listOf(filler, word("other"), word("third")), random = Random(0))
        val counted = session.queue.single { it.counted }
        assertEquals(ensure, counted.word)
        assertEquals(QuizFormat.Meaning, counted.format)
        assertEquals(1, counted.sentenceIndex)
        // 사이를 채우는 단어는 셋을 채울 만큼만 쓰고 결과를 세지 않는다
        assertEquals(2, session.queue.count { it.word.id != "ensure" } / 2)
        assertTrue(session.queue.filter { it.word.id != "ensure" }.none { it.counted })
    }

    @Test
    fun `새 단어 익히기의 답은 일정에 반영하지 않고 맞힌 수만 센다`() {
        val session = WordSession.learn(listOf(ensure, retrieve, word("third")), fillers = emptyList(), random = Random(0))
        var current = session
        while (current.item.kind != ItemKind.Quiz) current = current.next()
        val (afterFirst, saved) = current.pickRight()
        assertEquals(false, saved?.scheduled)
        current = afterFirst
        assertTrue(current.recalledWordIds.isEmpty())
    }

    @Test
    fun `보기로 맞혀도 완료하지 않고 두 문제 뒤 재확인한 답으로만 다시 볼 단어를 가른다`() {
        for (recovers in listOf(true, false)) {
            var session = WordSession.learn(listOf(ensure), listOf(word("bus"), word("milk"), word("tea")), Random(3))
            var attempts = 0
            var helpAt = -1
            while (!session.finished) {
                val item = session.item
                if (item.kind == ItemKind.Explain) {
                    session = session.next()
                    continue
                }
                if (item.word == ensure && item.format == QuizFormat.Choice && item.retries == 1) helpAt = session.position
                val meaning = item.word == ensure && item.format == QuizFormat.Meaning
                if (meaning && ++attempts == 2) {
                    assertTrue(helpAt >= 0)
                    assertTrue(session.queue.subList(helpAt + 1, session.position).count { it.word != ensure && it.kind == ItemKind.Quiz } >= 2)
                    assertTrue(session.recalledWordIds.isEmpty())
                }
                val right = !meaning || (attempts == 2 && recovers)
                session = (if (right) session.pickRight() else session.pickWrong()).first.next()
            }
            assertEquals(2, attempts)
            assertEquals(if (recovers) setOf(ensure.id) else emptySet<String>(), session.recalledWordIds)
        }
    }

    @Test
    fun `섞인 회차에서 틀린 뜻을 다시 묻기 전에는 같은 단어의 활용 문제가 끼지 않는다`() {
        var session = WordSession.learn(listOf(ensure, retrieve, word("third"), word("fourth")), emptyList(), Random(0))
        while (!session.item.counted) {
            session = if (session.item.kind == ItemKind.Explain) session.next() else session.pickRight().first.next()
        }
        val missed = session.item.word
        val answered = session.pickWrong().first
        val afterHelp = answered.queue.drop(answered.position + 2)
        val beforeCheck = afterHelp.takeWhile { !(it.word == missed && it.counted) }
        assertTrue(beforeCheck.none { it.word == missed })
        assertTrue(beforeCheck.count { it.kind == ItemKind.Quiz } >= 2)
        assertEquals(1, afterHelp.drop(beforeCheck.size + 1).count { it.word == missed && it.format == practiceFormat(missed) })
    }

    @Test
    fun `다음 날 회상 예문은 첫날 설명과 문제와 힌트와 재출제에서 쓰지 않는다`() {
        val firstDay = WordSession.learn(listOf(ensure, retrieve, word("third")), emptyList(), Random(0))
        val review = WordSession.review(listOf(ensure), mapOf(ensure.id to 1), Random(0))
        val reserved = review.item.sentence
        for (item in firstDay.queue.filter { it.word == ensure }) {
            assertTrue(item.sentence != reserved)
            assertTrue(item.hintSentence != reserved)
            val retry = item.retry(SessionMode.Learn)
            assertTrue(retry.sentence != reserved && retry.retry(SessionMode.Learn).sentence != reserved)
        }
        assertFalse(review.started)
        assertTrue(review.checkMeaning("보장", 1).started)
    }

    @Test
    fun `같은 문제의 선택지 순서는 늘 같고 정답 하나와 오답 셋이다`() {
        val session = WordSession.review(listOf(ensure), mapOf("ensure" to 1), Random(0))
        assertEquals(session.choices, session.copy().choices)
        assertEquals(setOf(ensure.meaning) + ensure.distractors, session.choices.toSet())
    }

    @Test
    fun `첫 답이 틀린 단어의 결과는 내일 복습이고 맞힌 단어는 그 답으로 정한 다음 시점이다`() {
        var session = WordSession.review(listOf(ensure, retrieve), mapOf("ensure" to 3, "retrieve" to 1), Random(0))
        repeat(2) {
            val (answered, _) = if (session.item.word.id == "ensure") session.pickWrong() else session.pickRight()
            session = if (it == 0) answered.next() else answered
        }
        assertEquals("내일 복습", session.reviewOutcome("ensure"))
        assertEquals("3일 뒤 복습", session.reviewOutcome("retrieve"))
        assertEquals(1, session.firstTryRight)
    }
}
